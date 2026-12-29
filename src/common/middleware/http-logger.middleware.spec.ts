import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import { UserRole } from '../enums/database.enums';
import {
  HttpLoggerMiddleware,
  REQUEST_ID_HEADER,
  REQUEST_ID_RESPONSE_HEADER,
  resolveRequestId,
  sanitizeRequestUrl,
  type HttpResponseLocals,
} from './http-logger.middleware';

interface MockResponseEmitter extends EventEmitter {
  statusCode: number;
  writableFinished: boolean;
  locals?: HttpResponseLocals;
  setHeader: jest.Mock;
}

function createMockConfigService(nodeEnv: string): ConfigService {
  return {
    get: jest.fn((key: string) => (key === 'NODE_ENV' ? nodeEnv : undefined)),
  } as unknown as ConfigService;
}

function createReqResMock(options?: {
  method?: string;
  path?: string;
  url?: string;
  originalUrl?: string;
  ip?: string | undefined;
  remoteAddress?: string;
  headers?: Record<string, string | string[] | undefined>;
  statusCode?: number;
  userId?: string;
  withLocals?: boolean;
}) {
  const req = {
    method: options?.method ?? 'GET',
    path: options?.path ?? '/api/v1/products',
    url: options?.url ?? '/api/v1/products',
    originalUrl: options?.originalUrl ?? options?.url ?? '/api/v1/products',
    ip: options && 'ip' in options ? options.ip : '127.0.0.1',
    socket: options?.remoteAddress ? { remoteAddress: options.remoteAddress } : undefined,
    headers: options?.headers ?? {},
    user: options?.userId
      ? { sub: options.userId, email: 'user@example.com', role: UserRole.CUSTOMER }
      : undefined,
  } as unknown as Request;

  const emitter = new EventEmitter() as MockResponseEmitter;
  emitter.statusCode = options?.statusCode ?? 200;
  emitter.writableFinished = false;
  emitter.locals = options?.withLocals === false ? undefined : {};
  emitter.setHeader = jest.fn();

  const next = jest.fn() as NextFunction;

  return { req, res: emitter as unknown as Response, emitter, next };
}

function getFirstLoggedMessage(spy: jest.SpyInstance): string {
  const firstCall = spy.mock.calls[0] as unknown[] | undefined;
  const firstArg = firstCall?.[0];
  return typeof firstArg === 'string' ? firstArg : '';
}

describe('HttpLoggerMiddleware', () => {
  describe('resolveRequestId', () => {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    it('reuses valid trimmed X-Request-Id from string or array header', () => {
      expect(resolveRequestId('  req-trace_123.45  ')).toBe('req-trace_123.45');
      expect(resolveRequestId(['req-first-001', 'req-second-002'])).toBe('req-first-001');
    });

    it.each([
      undefined,
      '',
      'short',
      'bad\r\ninjected-header',
      'has spaces in request id',
      'a'.repeat(129),
    ])('generates a UUID when header value is invalid (%p)', (headerValue) => {
      expect(resolveRequestId(headerValue)).toMatch(uuidRegex);
    });
  });

  describe('sanitizeRequestUrl', () => {
    it.each([
      ['/api/v1/products', '/api/v1/products'],
      ['/api/v1/products?', '/api/v1/products'],
      ['/api/v1/products?q=monstera&page=1', '/api/v1/products?q=monstera&page=1'],
      [
        '/api/v1/auth/verify-email?token=super-secret-token',
        '/api/v1/auth/verify-email?token=[REDACTED]',
      ],
      [
        '/api/v1/auth/verify-email?%74oken=encoded-secret&lang=vi',
        '/api/v1/auth/verify-email?%74oken=[REDACTED]&lang=vi',
      ],
      [
        '/api/v1/payments/vnpay-ipn?vnp_TxnRef=abc123&vnp_ResponseCode=00&vnp_SecureHash=deadbeef',
        '/api/v1/payments/vnpay-ipn?vnp_TxnRef=abc123&vnp_ResponseCode=00&vnp_SecureHash=[REDACTED]',
      ],
      ['/api/v1/test?%E0%A4%A=1&flag&&token', '/api/v1/test?%E0%A4%A=1&flag&&token=[REDACTED]'],
    ])('sanitizes %s -> %s', (input, expected) => {
      expect(sanitizeRequestUrl(input)).toBe(expected);
    });
  });

  describe('middleware execution', () => {
    let logSpy: jest.SpyInstance;
    let warnSpy: jest.SpyInstance;
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
      logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errorSpy.mockRestore();
    });

    it('logs 2xx request with requestId, userId, duration, ip and sanitized query', () => {
      const middleware = new HttpLoggerMiddleware(createMockConfigService('development'));
      const { req, res, emitter, next } = createReqResMock({
        method: 'GET',
        path: '/api/v1/auth/verify-email',
        originalUrl: '/api/v1/auth/verify-email?token=raw-secret-123',
        headers: { [REQUEST_ID_HEADER]: 'req-abc-123456' },
        statusCode: 200,
        userId: 'user-uuid-1',
        ip: '10.0.0.5',
      });

      middleware.use(req, res, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(emitter.setHeader).toHaveBeenCalledWith(REQUEST_ID_RESPONSE_HEADER, 'req-abc-123456');
      expect(emitter.locals?.requestId).toBe('req-abc-123456');

      emitter.writableFinished = true;
      emitter.emit('finish');
      emitter.emit('close');

      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).not.toHaveBeenCalled();
      expect(errorSpy).not.toHaveBeenCalled();

      const loggedMessage = getFirstLoggedMessage(logSpy);
      expect(loggedMessage).toContain('[req-abc-123456]');
      expect(loggedMessage).toContain('GET /api/v1/auth/verify-email?token=[REDACTED] 200');
      expect(loggedMessage).toContain('ip=10.0.0.5 user=user-uuid-1');
      expect(loggedMessage).not.toContain('raw-secret-123');
    });

    it('logs 4xx with warn and includes errorCode from res.locals', () => {
      const middleware = new HttpLoggerMiddleware(createMockConfigService('production'));
      const { req, res, emitter, next } = createReqResMock({
        method: 'POST',
        path: '/api/v1/orders',
        originalUrl: '/api/v1/orders',
        statusCode: 409,
        ip: undefined,
        remoteAddress: '192.168.1.10',
      });

      middleware.use(req, res, next);
      if (emitter.locals) {
        emitter.locals.errorCode = 'INSUFFICIENT_STOCK';
      }
      emitter.writableFinished = true;
      emitter.emit('finish');

      expect(warnSpy).toHaveBeenCalledTimes(1);
      const loggedMessage = getFirstLoggedMessage(warnSpy);
      expect(loggedMessage).toContain('POST /api/v1/orders 409');
      expect(loggedMessage).toContain(
        'ip=192.168.1.10 user=anonymous errorCode=INSUFFICIENT_STOCK',
      );
    });

    it('logs 5xx with error and handles missing locals/ip/originalUrl gracefully', () => {
      const middleware = new HttpLoggerMiddleware(createMockConfigService('production'));
      const { req, res, emitter, next } = createReqResMock({
        method: 'GET',
        path: '/api/v1/orders',
        url: '/api/v1/orders',
        originalUrl: '',
        statusCode: 500,
        ip: undefined,
        withLocals: false,
      });

      middleware.use(req, res, next);
      emitter.writableFinished = true;
      emitter.emit('finish');

      expect(errorSpy).toHaveBeenCalledTimes(1);
      const loggedMessage = getFirstLoggedMessage(errorSpy);
      expect(loggedMessage).toContain('GET /api/v1/orders 500');
      expect(loggedMessage).toContain('ip=- user=anonymous');
    });

    it('logs aborted connection (close before finish) once as 499 warn', () => {
      const middleware = new HttpLoggerMiddleware(createMockConfigService('development'));
      const { req, res, emitter, next } = createReqResMock({
        method: 'POST',
        path: '/api/v1/uploads/products',
        originalUrl: '/api/v1/uploads/products',
      });

      middleware.use(req, res, next);
      emitter.writableFinished = false;
      emitter.emit('close');
      emitter.emit('finish');

      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(logSpy).not.toHaveBeenCalled();
      const loggedMessage = getFirstLoggedMessage(warnSpy);
      expect(loggedMessage).toContain('POST /api/v1/uploads/products 499');
      expect(loggedMessage).toContain('aborted=true');
    });

    it('still sets X-Request-Id but suppresses access logs in test env or /docs paths', () => {
      const testEnvMiddleware = new HttpLoggerMiddleware();
      const testCase = createReqResMock({
        headers: { [REQUEST_ID_HEADER]: 'req-test-env-01' },
      });
      testEnvMiddleware.use(testCase.req, testCase.res, testCase.next);
      testCase.emitter.emit('finish');
      expect(testCase.emitter.setHeader).toHaveBeenCalledWith(
        REQUEST_ID_RESPONSE_HEADER,
        'req-test-env-01',
      );
      expect(logSpy).not.toHaveBeenCalled();

      const devMiddleware = new HttpLoggerMiddleware(createMockConfigService('development'));
      const docsCase = createReqResMock({
        path: '/docs/swagger-ui.css',
        originalUrl: '/docs/swagger-ui.css',
      });
      devMiddleware.use(docsCase.req, docsCase.res, docsCase.next);
      docsCase.emitter.emit('finish');
      expect(docsCase.emitter.setHeader).toHaveBeenCalledWith(
        REQUEST_ID_RESPONSE_HEADER,
        expect.any(String),
      );
      expect(logSpy).not.toHaveBeenCalled();
    });
  });
});
