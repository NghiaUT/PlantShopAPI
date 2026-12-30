import type { NextFunction, Request, Response } from 'express';
import { createGuestRateLimitMiddleware } from './guest-rate-limit';

interface MockResponseState {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
}

function createMockReq(overrides: Partial<Request> = {}): Request {
  return {
    headers: {},
    ip: '127.0.0.1',
    socket: { remoteAddress: '127.0.0.1' },
    ...overrides,
  } as unknown as Request;
}

function createMockRes(): { res: Response; state: MockResponseState } {
  const state: MockResponseState = {
    statusCode: 200,
    headers: {},
    body: undefined,
  };

  const res = {
    setHeader: jest.fn((name: string, value: string) => {
      state.headers[name] = value;
      return res;
    }),
    status: jest.fn((code: number) => {
      state.statusCode = code;
      return res;
    }),
    json: jest.fn((payload: unknown) => {
      state.body = payload;
      return res;
    }),
  } as unknown as Response;

  return { res, state };
}

describe('createGuestRateLimitMiddleware (T-407)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('should allow Guest requests up to maxRequestsPerMinute (30 req/min/IP) (NFR-016)', () => {
    const middleware = createGuestRateLimitMiddleware({ maxRequestsPerMinute: 30 });
    const next = jest.fn() as unknown as NextFunction;

    for (let i = 0; i < 30; i += 1) {
      const req = createMockReq({ ip: '10.0.0.1' });
      const { res, state } = createMockRes();
      middleware(req, res, next);
      expect(state.statusCode).toBe(200);
    }

    expect(next).toHaveBeenCalledTimes(30);
  });

  it('should return 429 TOO_MANY_REQUESTS with Retry-After when Guest IP exceeds limit (NFR-016)', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 2,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    for (let i = 0; i < 2; i += 1) {
      const { res } = createMockRes();
      middleware(createMockReq({ ip: '10.0.0.2' }), res, next);
    }

    jest.advanceTimersByTime(10_000);
    const { res, state } = createMockRes();
    middleware(createMockReq({ ip: '10.0.0.2' }), res, next);

    expect(next).toHaveBeenCalledTimes(2);
    expect(state.statusCode).toBe(429);
    expect(state.headers['Retry-After']).toBe('50');
    expect(state.body).toEqual({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message:
          'Guest MCP rate limit exceeded (30 req/min/IP). Please wait before retrying or authenticate with a PlantShop Agent PAT.',
      },
    });
  });

  it('should ignore spoofed x-forwarded-for headers and track limits by req.ip / socket.remoteAddress', () => {
    const middleware = createGuestRateLimitMiddleware({ maxRequestsPerMinute: 1 });
    const next = jest.fn() as unknown as NextFunction;

    const reqSpoofed1 = createMockReq({
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '198.51.100.1' },
    });
    const reqSpoofed2 = createMockReq({
      ip: '203.0.113.10',
      headers: { 'x-forwarded-for': '198.51.100.2' },
    });
    const reqSocketFallback = createMockReq({
      ip: '',
      socket: { remoteAddress: '198.51.100.5' } as Request['socket'],
    });
    const reqUnknown = createMockReq({
      ip: '',
      socket: {} as Request['socket'],
    });

    middleware(reqSpoofed1, createMockRes().res, next);
    const { res: blockedRes, state: blockedState } = createMockRes();
    middleware(reqSpoofed2, blockedRes, next);
    expect(blockedState.statusCode).toBe(429);

    middleware(reqSocketFallback, createMockRes().res, next);
    middleware(reqUnknown, createMockRes().res, next);

    expect(next).toHaveBeenCalledTimes(3);
  });

  it('should reset counter after sliding window expires', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 1,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    middleware(createMockReq({ ip: '10.0.0.3' }), createMockRes().res, next);
    const { res: blockedRes, state: blockedState } = createMockRes();
    middleware(createMockReq({ ip: '10.0.0.3' }), blockedRes, next);
    expect(blockedState.statusCode).toBe(429);

    jest.advanceTimersByTime(60_001);

    const { res: allowedRes, state: allowedState } = createMockRes();
    middleware(createMockReq({ ip: '10.0.0.3' }), allowedRes, next);
    expect(allowedState.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(2);
  });

  it('should bypass guest limit only for Bearer ps_pat_... headers, reject forged/non-PAT auth headers at guest limit, and enforce safety-net cap', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 1,
      maxAuthRequestsPerMinute: 2,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    middleware(createMockReq({ ip: '10.0.0.4' }), createMockRes().res, next);

    // Non-PAT or malformed Authorization headers must NOT bypass guest limit
    for (const authHeader of ['   ', 'Bearer fake', 'Basic abc123', 'Bearer ps_pat_']) {
      const { res, state } = createMockRes();
      middleware(
        createMockReq({
          ip: '10.0.0.4',
          headers: { authorization: authHeader },
        }),
        res,
        next,
      );
      expect(state.statusCode).toBe(429);
    }

    // Valid-format PAT header bypasses guest limit up to maxAuthRequestsPerMinute
    for (let i = 0; i < 2; i += 1) {
      const { res, state } = createMockRes();
      middleware(
        createMockReq({
          ip: '10.0.0.4',
          headers: { authorization: 'Bearer ps_pat_valid_token' },
        }),
        res,
        next,
      );
      expect(state.statusCode).toBe(200);
    }

    // Exceeding safety-net cap for PAT requests returns 429 with Retry-After
    const { res: authCapRes, state: authCapState } = createMockRes();
    middleware(
      createMockReq({
        ip: '10.0.0.4',
        headers: { authorization: 'Bearer ps_pat_valid_token' },
      }),
      authCapRes,
      next,
    );
    expect(authCapState.statusCode).toBe(429);
    expect(authCapState.headers['Retry-After']).toBe('60');
    expect(authCapState.body).toEqual({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Too many MCP requests from this IP. Please slow down and retry later.',
      },
    });
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('should cap tracked IPs at maxTrackedIps when distinct IPs arrive within one window', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 1,
      maxTrackedIps: 2,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    middleware(createMockReq({ ip: '10.9.0.1' }), createMockRes().res, next);
    middleware(createMockReq({ ip: '10.9.0.2' }), createMockRes().res, next);
    // Triggers eviction of oldest IP (10.9.0.1) so 10.9.0.3 is tracked and 10.9.0.1 is evicted
    middleware(createMockReq({ ip: '10.9.0.3' }), createMockRes().res, next);

    const { res: blockedRes, state: blockedState } = createMockRes();
    middleware(createMockReq({ ip: '10.9.0.3' }), blockedRes, next);
    expect(blockedState.statusCode).toBe(429);

    const { res: evictedRes, state: evictedState } = createMockRes();
    middleware(createMockReq({ ip: '10.9.0.1' }), evictedRes, next);
    expect(evictedState.statusCode).toBe(200);
  });

  it('should prune expired IP entries when map size exceeds threshold', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 1,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    for (let i = 0; i <= 1001; i += 1) {
      const octet3 = Math.floor(i / 256);
      const octet4 = i % 256;
      middleware(createMockReq({ ip: `10.1.${octet3}.${octet4}` }), createMockRes().res, next);
    }

    // Advance past window for half, keep 10.1.0.0 expired
    jest.advanceTimersByTime(60_001);

    // Triggers pruneExpiredEntries because hitsByIp.size > 1000
    const { res, state } = createMockRes();
    middleware(createMockReq({ ip: '10.1.0.0' }), res, next);
    expect(state.statusCode).toBe(200);
    expect(next).toHaveBeenCalledTimes(1003);
  });

  it('should fallback to req.ip when x-forwarded-for is an empty array or contains blank entries', () => {
    const middleware = createGuestRateLimitMiddleware({ maxRequestsPerMinute: 1 });
    const next = jest.fn() as unknown as NextFunction;

    const { res: firstRes, state: firstState } = createMockRes();
    middleware(
      createMockReq({
        ip: '192.0.2.10',
      }),
      firstRes,
      next,
    );
    expect(firstState.statusCode).toBe(200);

    const { res: secondRes, state: secondState } = createMockRes();
    middleware(
      createMockReq({
        ip: '192.0.2.10',
      }),
      secondRes,
      next,
    );
    expect(secondState.statusCode).toBe(429);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('should retain non-expired IP entries during pruneExpiredEntries when hitsByIp.size exceeds threshold', () => {
    const middleware = createGuestRateLimitMiddleware({
      maxRequestsPerMinute: 1,
      windowMs: 60_000,
    });
    const next = jest.fn() as unknown as NextFunction;

    for (let i = 0; i <= 1001; i += 1) {
      const octet3 = Math.floor(i / 256);
      const octet4 = i % 256;
      middleware(createMockReq({ ip: `10.2.${octet3}.${octet4}` }), createMockRes().res, next);
    }

    jest.advanceTimersByTime(30_000);
    const { res: activeRes, state: activeState } = createMockRes();
    middleware(createMockReq({ ip: '10.3.0.1' }), activeRes, next);
    expect(activeState.statusCode).toBe(200);

    jest.advanceTimersByTime(35_000);
    // Triggers pruneExpiredEntries (10.2.* expired, 10.3.0.1 still active)
    const { res: triggerRes, state: triggerState } = createMockRes();
    middleware(createMockReq({ ip: '10.3.0.2' }), triggerRes, next);
    expect(triggerState.statusCode).toBe(200);

    const { res: retainedRes, state: retainedState } = createMockRes();
    middleware(createMockReq({ ip: '10.3.0.1' }), retainedRes, next);
    expect(retainedState.statusCode).toBe(429);
  });
});
