import 'reflect-metadata';
import { type ExecutionContext, HttpStatus, type Type } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { type JwtService } from '@nestjs/jwt';
import { AppModule } from '../../app.module';
import {
  AGENT_TOKEN_DEFAULT_RATE_LIMIT_PER_MINUTE,
  AGENT_TOKEN_RATE_LIMIT_WINDOW_MS,
  AGENT_TOKEN_RAW_PREFIX,
} from '../../modules/agent-tokens/agent-tokens.constants';
import {
  type AgentTokensService,
  type AuthenticatedPatResult,
} from '../../modules/agent-tokens/agent-tokens.service';
import { ERROR_CODES } from '../constants/error-codes';
import {
  AGENT_SCOPE_KEY,
  AgentScope as AgentScopeDecorator,
  type AgentScopeValue,
} from '../decorators/agent-scope.decorator';
import {
  type AgentTokenAuthPayload,
  type AuthContext,
  type AuthenticatedRequest,
  extractAuthContext,
  type JwtUserPayload,
} from '../decorators/current-user.decorator';
import { AgentScope, UserRole } from '../enums/database.enums';
import { AppException } from '../exceptions/app.exception';
import { AgentRateLimitGuard } from './agent-rate-limit.guard';
import { AgentScopeGuard } from './agent-scope.guard';
import { DualAuthGuard } from './dual-auth.guard';
import { RolesGuard } from './roles.guard';

class ScopeDecoratedController {
  @AgentScopeDecorator(AgentScope.READ)
  readRoute(): void {}

  @AgentScopeDecorator('plan')
  planRoute(): void {}

  @AgentScopeDecorator(AgentScope.ORDER)
  orderRoute(): void {}

  undecoratedRoute(): void {}
}

@AgentScopeDecorator(AgentScope.READ)
class ClassLevelScopeController {
  inheritedReadRoute(): void {}

  @AgentScopeDecorator(AgentScope.PLAN)
  overriddenPlanRoute(): void {}
}

function createPatPayload(overrides: Partial<AgentTokenAuthPayload> = {}): AgentTokenAuthPayload {
  return {
    id: '60000000-0000-4000-8000-000000000001',
    userId: '10000000-0000-4000-8000-000000000002',
    name: 'Cursor Assistant',
    tokenPrefix: 'ps_pat_9a1b2c3d',
    scopes: [AgentScope.READ],
    allowUsePoints: false,
    maxOrdersPerDay: null,
    maxOrderSubtotal: null,
    shippingReceiverName: null,
    shippingPhone: null,
    shippingAddress: null,
    expiresAt: new Date('2027-01-28T00:00:00.000Z'),
    ...overrides,
  };
}

function createGuardContext(
  request: AuthenticatedRequest & { headers?: { authorization?: string } },
  handler: (...args: unknown[]) => unknown = () => undefined,
  controllerClass: Type<unknown> = ScopeDecoratedController,
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

describe('Agent Auth Decorators, Context Helpers & AppModule Guard Order (T-403)', () => {
  it.each([
    { method: 'readRoute' as const, expected: AgentScope.READ },
    { method: 'planRoute' as const, expected: 'plan' },
    { method: 'orderRoute' as const, expected: AgentScope.ORDER },
  ])(
    '@AgentScope($expected) sets AGENT_SCOPE_KEY metadata on $method (FR-030, BR-031)',
    ({ method, expected }) => {
      const descriptor = Object.getOwnPropertyDescriptor(
        ScopeDecoratedController.prototype,
        method,
      );
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, descriptor?.value as object)).toBe(expected);
    },
  );

  it('@AgentScope(...) sets class-level metadata and leaves undecorated routes undefined', () => {
    expect(Reflect.getMetadata(AGENT_SCOPE_KEY, ClassLevelScopeController)).toBe(AgentScope.READ);
    const descriptor = Object.getOwnPropertyDescriptor(
      ScopeDecoratedController.prototype,
      'undecoratedRoute',
    );
    expect(Reflect.getMetadata(AGENT_SCOPE_KEY, descriptor?.value as object)).toBeUndefined();
  });

  it('extractAuthContext returns request.authContext (JWT, PAT, or undefined) (FR-030)', () => {
    const jwtContext: AuthContext = { type: 'JWT' };
    const patContext: AuthContext = { type: 'PAT', token: createPatPayload() };

    expect(extractAuthContext(undefined, createGuardContext({ authContext: jwtContext }))).toEqual(
      jwtContext,
    );
    expect(extractAuthContext(undefined, createGuardContext({ authContext: patContext }))).toEqual(
      patContext,
    );
    expect(extractAuthContext(undefined, createGuardContext({}))).toBeUndefined();
  });

  it('registers global APP_GUARD providers in AppModule in exact order: DualAuthGuard -> AgentRateLimitGuard -> AgentScopeGuard -> RolesGuard (NFR-016, ADR-015)', () => {
    const providers = Reflect.getMetadata('providers', AppModule) as Array<{
      provide?: unknown;
      useClass?: unknown;
    }>;
    const guardClasses = providers
      .filter((provider) => provider.provide === APP_GUARD)
      .map((provider) => provider.useClass);

    expect(guardClasses).toEqual([DualAuthGuard, AgentRateLimitGuard, AgentScopeGuard, RolesGuard]);
  });
});

describe('DualAuthGuard (T-403)', () => {
  const createGuard = (options: {
    isPublic?: boolean;
    verifyImpl?: jest.Mock;
    authenticatePatImpl?: jest.Mock;
  }) => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(options.isPublic ?? false),
    } as unknown as Reflector;
    const verifyAsync = options.verifyImpl ?? jest.fn();
    const jwtService = { verifyAsync } as unknown as JwtService;
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('test-access-secret'),
    } as unknown as ConfigService;
    const authenticatePat = options.authenticatePatImpl ?? jest.fn();
    const agentTokensService = { authenticatePat } as unknown as AgentTokensService;

    return {
      guard: new DualAuthGuard(reflector, jwtService, configService, agentTokensService),
      verifyAsync,
      authenticatePat,
    };
  };

  it('allows @Public() routes without requiring Authorization header or calling PAT/JWT verification (FR-030)', async () => {
    const { guard, verifyAsync, authenticatePat } = createGuard({ isPublic: true });
    const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {};

    const allowed = await guard.canActivate(createGuardContext(request));

    expect(allowed).toBe(true);
    expect(verifyAsync).not.toHaveBeenCalled();
    expect(authenticatePat).not.toHaveBeenCalled();
    expect(request.user).toBeUndefined();
    expect(request.authContext).toBeUndefined();
  });

  it.each([undefined, '', 'Basic abc', 'Bearer', 'Bearer   ', 'Bearer a b', 'bearer token'])(
    'throws 401 UNAUTHORIZED when Authorization header is %p on protected route (FR-030)',
    async (authorization) => {
      const { guard, verifyAsync, authenticatePat } = createGuard({ isPublic: false });

      await expectAppError(
        () => guard.canActivate(createGuardContext({ headers: { authorization } })),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );

      expect(verifyAsync).not.toHaveBeenCalled();
      expect(authenticatePat).not.toHaveBeenCalled();
    },
  );

  it('authenticates Bearer ps_pat_... via AgentTokensService.authenticatePat and attaches request.user and authContext={ type: "PAT", token } (FR-030, NFR-016)', async () => {
    const rawPat = `${AGENT_TOKEN_RAW_PREFIX}${'ab'.repeat(32)}`;
    const authResult: AuthenticatedPatResult = {
      user: {
        sub: '10000000-0000-4000-8000-000000000002',
        email: 'customer@plantshop.vn',
        role: UserRole.CUSTOMER,
      },
      token: createPatPayload({ scopes: [AgentScope.READ, AgentScope.PLAN] }),
    };
    const authenticatePat = jest.fn().mockResolvedValue(authResult);
    const { guard, verifyAsync } = createGuard({ authenticatePatImpl: authenticatePat });
    const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {
      headers: { authorization: `Bearer ${rawPat}` },
    };

    const allowed = await guard.canActivate(createGuardContext(request));

    expect(allowed).toBe(true);
    expect(authenticatePat).toHaveBeenCalledWith(rawPat);
    expect(verifyAsync).not.toHaveBeenCalled();
    expect(request.user).toEqual(authResult.user);
    expect(request.authContext).toEqual({
      type: 'PAT',
      token: authResult.token,
    } satisfies AuthContext);
  });

  it.each([
    {
      label: '401 INVALID_AGENT_TOKEN (unknown/revoked/expired PAT)',
      statusCode: HttpStatus.UNAUTHORIZED,
      errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
    },
    {
      label: '403 FORBIDDEN (ADMIN PAT rejected)',
      statusCode: HttpStatus.FORBIDDEN,
      errorCode: ERROR_CODES.FORBIDDEN,
    },
  ])(
    'propagates $label from AgentTokensService.authenticatePat without setting request.user/authContext (FR-030, BR-029)',
    async ({ statusCode, errorCode }) => {
      const authenticatePat = jest.fn().mockRejectedValue(
        new AppException({
          statusCode,
          errorCode,
          message: 'PAT rejected',
        }),
      );
      const { guard, verifyAsync } = createGuard({ authenticatePatImpl: authenticatePat });
      const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {
        headers: { authorization: `Bearer ${AGENT_TOKEN_RAW_PREFIX}invalid` },
      };

      await expectAppError(
        () => guard.canActivate(createGuardContext(request)),
        statusCode,
        errorCode,
      );

      expect(verifyAsync).not.toHaveBeenCalled();
      expect(request.user).toBeUndefined();
      expect(request.authContext).toBeUndefined();
    },
  );

  it('verifies standard JWT statelessly via JwtAuthGuard and attaches request.user and authContext={ type: "JWT" } (FR-030)', async () => {
    const verifyAsync = jest.fn().mockResolvedValue({
      sub: '10000000-0000-4000-8000-000000000002',
      email: 'customer@plantshop.vn',
      role: UserRole.CUSTOMER,
      iat: 1700000000,
      exp: 1700000900,
    });
    const { guard, authenticatePat } = createGuard({ verifyImpl: verifyAsync });
    const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {
      headers: { authorization: 'Bearer header.payload.signature' },
    };

    const allowed = await guard.canActivate(createGuardContext(request));

    expect(allowed).toBe(true);
    expect(authenticatePat).not.toHaveBeenCalled();
    expect(verifyAsync).toHaveBeenCalledWith('header.payload.signature', {
      secret: 'test-access-secret',
    });
    expect(request.user).toEqual({
      sub: '10000000-0000-4000-8000-000000000002',
      email: 'customer@plantshop.vn',
      role: UserRole.CUSTOMER,
    } satisfies JwtUserPayload);
    expect(request.authContext).toEqual({ type: 'JWT' });
  });

  it('throws 401 UNAUTHORIZED when standard JWT is invalid, expired, or has invalid claims (FR-030)', async () => {
    const expiredGuard = createGuard({
      verifyImpl: jest.fn().mockRejectedValue(new Error('jwt expired')),
    });
    const req1: AuthenticatedRequest & { headers?: { authorization?: string } } = {
      headers: { authorization: 'Bearer expired.jwt.token' },
    };
    await expectAppError(
      () => expiredGuard.guard.canActivate(createGuardContext(req1)),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
    );
    expect(req1.user).toBeUndefined();
    expect(req1.authContext).toBeUndefined();

    const badClaimsGuard = createGuard({
      verifyImpl: jest.fn().mockResolvedValue({ sub: '', email: 'x@y.vn', role: 'INVALID' }),
    });
    const req2: AuthenticatedRequest & { headers?: { authorization?: string } } = {
      headers: { authorization: 'Bearer malformed.claims.token' },
    };
    await expectAppError(
      () => badClaimsGuard.guard.canActivate(createGuardContext(req2)),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
    );
    expect(req2.user).toBeUndefined();
    expect(req2.authContext).toBeUndefined();
  });
});

describe('AgentScopeGuard (Default-Deny) (T-403)', () => {
  const realReflector = new Reflector();

  it('allows request when authContext is undefined (@Public()) or authContext.type === "JWT" (FR-030)', () => {
    const guard = new AgentScopeGuard(realReflector);
    const undecoratedHandler = ScopeDecoratedController.prototype.undecoratedRoute.bind(
      new ScopeDecoratedController(),
    );

    expect(
      guard.canActivate(createGuardContext({}, undecoratedHandler, ScopeDecoratedController)),
    ).toBe(true);
    expect(
      guard.canActivate(
        createGuardContext(
          { authContext: { type: 'JWT' } },
          undecoratedHandler,
          ScopeDecoratedController,
        ),
      ),
    ).toBe(true);
  });

  it('throws 403 AGENT_SCOPE_DENIED when authContext.type === "PAT" and route has no @AgentScope metadata (Default-Deny) (FR-030, BR-031, NFR-016, ADR-015)', async () => {
    const guard = new AgentScopeGuard(realReflector);
    const undecoratedHandler = Object.getOwnPropertyDescriptor(
      ScopeDecoratedController.prototype,
      'undecoratedRoute',
    )?.value as () => void;

    await expectAppError(
      () =>
        guard.canActivate(
          createGuardContext(
            {
              authContext: {
                type: 'PAT',
                token: createPatPayload({
                  scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
                }),
              },
            },
            undecoratedHandler,
            ScopeDecoratedController,
          ),
        ),
      HttpStatus.FORBIDDEN,
      ERROR_CODES.AGENT_SCOPE_DENIED,
    );
  });

  it.each<{ tokenScopes: AgentScope[]; requiredScope: AgentScopeValue }>([
    { tokenScopes: [AgentScope.READ], requiredScope: AgentScope.PLAN },
    { tokenScopes: [AgentScope.READ], requiredScope: AgentScope.ORDER },
    { tokenScopes: [AgentScope.READ, AgentScope.PLAN], requiredScope: AgentScope.ORDER },
    { tokenScopes: [AgentScope.PLAN], requiredScope: AgentScope.READ },
    { tokenScopes: [AgentScope.ORDER], requiredScope: AgentScope.READ },
    { tokenScopes: [AgentScope.ORDER], requiredScope: AgentScope.PLAN },
  ])(
    'throws 403 AGENT_SCOPE_DENIED when PAT scopes $tokenScopes lack required scope "$requiredScope" (FR-030, BR-031)',
    async ({ tokenScopes, requiredScope }) => {
      const reflector = {
        getAllAndOverride: jest.fn().mockReturnValue(requiredScope),
      } as unknown as Reflector;
      const guard = new AgentScopeGuard(reflector);

      await expectAppError(
        () =>
          guard.canActivate(
            createGuardContext({
              authContext: {
                type: 'PAT',
                token: createPatPayload({ scopes: tokenScopes }),
              },
            }),
          ),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.AGENT_SCOPE_DENIED,
      );
    },
  );

  it.each([
    {
      label: 'method-level @AgentScope(read)',
      controller: ScopeDecoratedController,
      method: 'readRoute',
      scopes: [AgentScope.READ],
    },
    {
      label: 'method-level @AgentScope("plan")',
      controller: ScopeDecoratedController,
      method: 'planRoute',
      scopes: [AgentScope.PLAN],
    },
    {
      label: 'method-level @AgentScope(order)',
      controller: ScopeDecoratedController,
      method: 'orderRoute',
      scopes: [AgentScope.READ, AgentScope.ORDER],
    },
    {
      label: 'class-level @AgentScope(read) inherited by handler',
      controller: ClassLevelScopeController,
      method: 'inheritedReadRoute',
      scopes: [AgentScope.READ],
    },
    {
      label: 'method-level @AgentScope(plan) overriding class-level @AgentScope(read)',
      controller: ClassLevelScopeController,
      method: 'overriddenPlanRoute',
      scopes: [AgentScope.PLAN],
    },
  ])(
    'allows request when PAT contains required scope ($label) (FR-030, BR-031)',
    ({ controller, method, scopes }) => {
      const guard = new AgentScopeGuard(realReflector);
      const handler = Object.getOwnPropertyDescriptor(controller.prototype, method)?.value as (
        ...args: unknown[]
      ) => unknown;

      const allowed = guard.canActivate(
        createGuardContext(
          {
            authContext: {
              type: 'PAT',
              token: createPatPayload({ scopes }),
            },
          },
          handler,
          controller,
        ),
      );

      expect(allowed).toBe(true);
    },
  );

  it('enforces method-level @AgentScope override over class-level @AgentScope (denies read-only PAT on plan override)', async () => {
    const guard = new AgentScopeGuard(realReflector);
    const handler = Object.getOwnPropertyDescriptor(
      ClassLevelScopeController.prototype,
      'overriddenPlanRoute',
    )?.value as () => void;

    await expectAppError(
      () =>
        guard.canActivate(
          createGuardContext(
            {
              authContext: {
                type: 'PAT',
                token: createPatPayload({ scopes: [AgentScope.READ] }),
              },
            },
            handler,
            ClassLevelScopeController,
          ),
        ),
      HttpStatus.FORBIDDEN,
      ERROR_CODES.AGENT_SCOPE_DENIED,
    );
  });
});

describe('AgentRateLimitGuard (T-403)', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  const createRateLimitGuard = (configuredLimit?: unknown) => {
    const configService = {
      get: jest.fn().mockReturnValue(configuredLimit),
    } as unknown as ConfigService;
    return new AgentRateLimitGuard(configService);
  };

  it('allows request without counting when authContext is undefined or authContext.type === "JWT" (FR-030)', () => {
    const guard = createRateLimitGuard(1);

    for (let i = 0; i < 5; i += 1) {
      expect(guard.canActivate(createGuardContext({}))).toBe(true);
      expect(guard.canActivate(createGuardContext({ authContext: { type: 'JWT' } }))).toBe(true);
    }
  });

  it('enforces default limit of 60 req/min per tokenId when config is omitted or invalid and throws 429 TOO_MANY_REQUESTS on 61st request (FR-030, NFR-016, ADR-015)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-29T10:00:00.000Z'));

    for (const badConfig of [undefined, 0, -10, Number.NaN, Number.POSITIVE_INFINITY, '60']) {
      const guard = createRateLimitGuard(badConfig);
      const patContext: AuthContext = {
        type: 'PAT',
        token: createPatPayload({ id: 'token-default-limit' }),
      };

      for (let i = 0; i < AGENT_TOKEN_DEFAULT_RATE_LIMIT_PER_MINUTE; i += 1) {
        expect(guard.canActivate(createGuardContext({ authContext: patContext }))).toBe(true);
      }

      await expectAppError(
        () => guard.canActivate(createGuardContext({ authContext: patContext })),
        HttpStatus.TOO_MANY_REQUESTS,
        ERROR_CODES.TOO_MANY_REQUESTS,
      );
    }
  });

  it('enforces configured per-token limit independently across distinct tokenIds and floors fractional configs (NFR-016)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-29T10:00:00.000Z'));
    const guard = createRateLimitGuard(2.9);

    const tokenA: AuthContext = { type: 'PAT', token: createPatPayload({ id: 'token-A' }) };
    const tokenB: AuthContext = { type: 'PAT', token: createPatPayload({ id: 'token-B' }) };

    expect(guard.canActivate(createGuardContext({ authContext: tokenA }))).toBe(true);
    expect(guard.canActivate(createGuardContext({ authContext: tokenA }))).toBe(true);
    await expectAppError(
      () => guard.canActivate(createGuardContext({ authContext: tokenA })),
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
    );

    // Distinct token-B still has full quota
    expect(guard.canActivate(createGuardContext({ authContext: tokenB }))).toBe(true);
    expect(guard.canActivate(createGuardContext({ authContext: tokenB }))).toBe(true);
    await expectAppError(
      () => guard.canActivate(createGuardContext({ authContext: tokenB })),
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
    );
  });

  it('resets quota using sliding 60s window without counting rejected 429 attempts, prunes expired buckets, and handles backward clock skew (NFR-016)', async () => {
    const startMs = new Date('2026-12-29T10:00:00.000Z').getTime();
    jest.useFakeTimers().setSystemTime(startMs);
    const guard = createRateLimitGuard(2);

    const tokenA: AuthContext = { type: 'PAT', token: createPatPayload({ id: 'token-A' }) };
    const tokenB: AuthContext = { type: 'PAT', token: createPatPayload({ id: 'token-B' }) };

    // t = 0ms: token-A req #1, token-B req #1
    expect(guard.canActivate(createGuardContext({ authContext: tokenA }))).toBe(true);
    expect(guard.canActivate(createGuardContext({ authContext: tokenB }))).toBe(true);

    // t = 30s: token-A req #2 (reaches limit 2)
    jest.setSystemTime(startMs + 30_000);
    expect(guard.canActivate(createGuardContext({ authContext: tokenA }))).toBe(true);

    // t = 50s: token-A req #3 rejected (must NOT extend window)
    jest.setSystemTime(startMs + 50_000);
    await expectAppError(
      () => guard.canActivate(createGuardContext({ authContext: tokenA })),
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
    );

    // t = 60s: req #1 (at t=0) expired AND prune runs (deletes idle expired token-B, keeps token-A's t=30s entry)
    jest.setSystemTime(startMs + AGENT_TOKEN_RATE_LIMIT_WINDOW_MS);
    expect(guard.canActivate(createGuardContext({ authContext: tokenA }))).toBe(true);

    // At t=60s, token-A now has [30s, 60s] -> next call rejected
    await expectAppError(
      () => guard.canActivate(createGuardContext({ authContext: tokenA })),
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
    );

    // Token-B had been pruned and starts fresh with full quota of 2
    expect(guard.canActivate(createGuardContext({ authContext: tokenB }))).toBe(true);
    expect(guard.canActivate(createGuardContext({ authContext: tokenB }))).toBe(true);

    // Backward clock skew resets lastPruneAt cleanly without throwing
    jest.setSystemTime(startMs + 10_000);
    const tokenC: AuthContext = { type: 'PAT', token: createPatPayload({ id: 'token-C' }) };
    expect(guard.canActivate(createGuardContext({ authContext: tokenC }))).toBe(true);
  });

  it('rate-limits PAT retry loops on disallowed/under-scoped routes before AgentScopeGuard short-circuits with 403 (NFR-016)', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-29T10:00:00.000Z'));
    const rateLimitGuard = createRateLimitGuard(2);
    const scopeGuard = new AgentScopeGuard(new Reflector());
    const undecoratedHandler = Object.getOwnPropertyDescriptor(
      ScopeDecoratedController.prototype,
      'undecoratedRoute',
    )?.value as () => void;
    const patContext: AuthContext = {
      type: 'PAT',
      token: createPatPayload({ id: 'token-retry-loop', scopes: [AgentScope.READ] }),
    };

    const executeOrderedGuards = (): boolean => {
      const ctx = createGuardContext(
        { authContext: patContext },
        undecoratedHandler,
        ScopeDecoratedController,
      );
      rateLimitGuard.canActivate(ctx);
      return scopeGuard.canActivate(ctx);
    };

    // Requests #1 and #2 consume quota and are denied by AgentScopeGuard (403)
    await expectAppError(
      executeOrderedGuards,
      HttpStatus.FORBIDDEN,
      ERROR_CODES.AGENT_SCOPE_DENIED,
    );
    await expectAppError(
      executeOrderedGuards,
      HttpStatus.FORBIDDEN,
      ERROR_CODES.AGENT_SCOPE_DENIED,
    );

    // Request #3 hits AgentRateLimitGuard (429) before reaching AgentScopeGuard
    await expectAppError(
      executeOrderedGuards,
      HttpStatus.TOO_MANY_REQUESTS,
      ERROR_CODES.TOO_MANY_REQUESTS,
    );
  });
});
