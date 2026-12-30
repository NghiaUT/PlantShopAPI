import 'reflect-metadata';
import {
  type ArgumentsHost,
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Logger,
  RequestMethod,
  type Type,
} from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { type ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError } from 'rxjs';
import { type DataSource, type Repository } from 'typeorm';
import { AppModule } from '../../app.module';
import { AgentAuditController } from '../../modules/agent-audit/agent-audit.controller';
import {
  type AgentAuditRequestLike,
  AgentAuditService,
} from '../../modules/agent-audit/agent-audit.service';
import { AgentAuditLog } from '../../modules/agent-audit/entities/agent-audit-log.entity';
import { AgentTokensController } from '../../modules/agent-tokens/agent-tokens.controller';
import { AgentTokensService } from '../../modules/agent-tokens/agent-tokens.service';
import { AgentToken } from '../../modules/agent-tokens/entities/agent-token.entity';
import { AuthController } from '../../modules/auth/auth.controller';
import { CarePlansController } from '../../modules/care-plans/care-plans.controller';
import { AdminCategoriesController } from '../../modules/categories/admin-categories.controller';
import { CategoriesController } from '../../modules/categories/categories.controller';
import { HealthController } from '../../modules/health/health.controller';
import { LlmsController } from '../../modules/llms/llms.controller';
import { NotificationsController } from '../../modules/notifications/notifications.controller';
import { AdminOrdersController } from '../../modules/orders/admin-orders.controller';
import { OrdersController } from '../../modules/orders/orders.controller';
import { PaymentsController } from '../../modules/payments/payments.controller';
import { AdminProductsController } from '../../modules/products/admin-products.controller';
import { ProductsController } from '../../modules/products/products.controller';
import { AdminReviewsController } from '../../modules/reviews/admin-reviews.controller';
import { ProductReviewsController } from '../../modules/reviews/product-reviews.controller';
import { ReviewsController } from '../../modules/reviews/reviews.controller';
import { ShoppingPlansController } from '../../modules/shopping-plans/shopping-plans.controller';
import { UploadsController } from '../../modules/uploads/uploads.controller';
import { User } from '../../modules/users/entities/user.entity';
import { UsersController } from '../../modules/users/users.controller';
import { WishlistsController } from '../../modules/wishlists/wishlists.controller';
import { ERROR_CODES } from '../constants/error-codes';
import { AGENT_SCOPE_KEY, type AgentScopeValue } from '../decorators/agent-scope.decorator';
import {
  type AgentTokenAuthPayload,
  type AuthenticatedRequest,
} from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AgentScope, UserRole } from '../enums/database.enums';
import { AppException } from '../exceptions/app.exception';
import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import { AgentRateLimitGuard } from '../guards/agent-rate-limit.guard';
import { AgentScopeGuard } from '../guards/agent-scope.guard';
import { RolesGuard } from '../guards/roles.guard';
import { sha256Hex } from '../utils/crypto.util';
import { AgentAuditInterceptor } from './agent-audit.interceptor';

const USER_ID = '10000000-0000-4000-8000-000000000002';
const ADMIN_ID = '10000000-0000-4000-8000-000000000001';
const TOKEN_ID = '60000000-0000-4000-8000-000000000001';
const ORDER_ID = '80000000-0000-4000-8000-000000000001';
const RAW_PAT = `ps_pat_${'a'.repeat(64)}`;

function createPatPayload(overrides: Partial<AgentTokenAuthPayload> = {}): AgentTokenAuthPayload {
  return {
    id: TOKEN_ID,
    userId: USER_ID,
    name: 'Claude Shopping Assistant',
    tokenPrefix: 'ps_pat_aaaaaaaa',
    scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
    allowUsePoints: false,
    maxOrdersPerDay: 3,
    maxOrderSubtotal: 2_000_000,
    shippingReceiverName: 'Nguyen Van A',
    shippingPhone: '0912345678',
    shippingAddress: '123 Duong Lang, Dong Da, Ha Noi',
    expiresAt: new Date('2027-01-28T00:00:00.000Z'),
    ...overrides,
  };
}

function createAuditServiceHarness() {
  const create = jest.fn((input: Partial<AgentAuditLog>) => ({ ...input }) as AgentAuditLog);
  const save = jest.fn((entity: AgentAuditLog) => Promise.resolve(entity));
  const findAndCount = jest.fn();

  const repository = {
    create,
    save,
    findAndCount,
  } as unknown as Repository<AgentAuditLog>;

  const agentAuditService = new AgentAuditService(repository);

  return { agentAuditService, create, save };
}

function createHttpExecutionContext(
  request: AgentAuditRequestLike & AuthenticatedRequest,
  statusCode = 200,
  handler: (...args: unknown[]) => unknown = () => undefined,
  controllerClass: Type<unknown> = OrdersController,
): { context: ExecutionContext; statusFn: jest.Mock; jsonFn: jest.Mock } {
  const statusFn = jest.fn();
  const jsonFn = jest.fn();
  const response = {
    statusCode,
    status: (code: number) => {
      statusFn(code);
      return { json: jsonFn };
    },
  };

  const context = {
    getHandler: () => handler,
    getClass: () => controllerClass,
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ExecutionContext;

  return { context, statusFn, jsonFn };
}

function createFilterHost(request: AgentAuditRequestLike & { path?: string }) {
  const statusFn = jest.fn<void, [number]>();
  const jsonFn = jest.fn<void, [Record<string, unknown>]>();
  const response = {
    status: (code: number) => {
      statusFn(code);
      return { json: jsonFn };
    },
  };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, statusFn, jsonFn };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise<void>((resolve) => setImmediate(resolve));
}

function createMockUser(overrides: Partial<User> = {}): User {
  const now = new Date('2026-12-01T00:00:00.000Z');
  return {
    id: USER_ID,
    email: 'customer@plantshop.vn',
    passwordHash: '$2b$10$hash',
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 100,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockAgentTokenEntity(overrides: Partial<AgentToken> = {}): AgentToken {
  const now = new Date('2026-12-20T00:00:00.000Z');
  const user = overrides.user ?? createMockUser();
  return {
    id: TOKEN_ID,
    userId: user.id,
    user,
    name: 'Claude Shopping Assistant',
    tokenPrefix: 'ps_pat_aaaaaaaa',
    tokenHash: sha256Hex(RAW_PAT),
    scopes: [AgentScope.READ],
    allowUsePoints: false,
    maxOrdersPerDay: null,
    maxOrderSubtotal: null,
    shippingReceiverName: null,
    shippingPhone: null,
    shippingAddress: null,
    expiresAt: new Date('2027-01-28T00:00:00.000Z'),
    lastUsedAt: null,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function collectControllerRoutes(controllerClass: Type<unknown>): Array<{
  controller: Type<unknown>;
  controllerName: string;
  methodName: string;
  httpMethod: string;
  fullPath: string;
  handler: (...args: unknown[]) => unknown;
}> {
  const controllerPath = (Reflect.getMetadata(PATH_METADATA, controllerClass) as string) ?? '';
  const prototype = controllerClass.prototype as Record<string, unknown>;
  const routes: Array<{
    controller: Type<unknown>;
    controllerName: string;
    methodName: string;
    httpMethod: string;
    fullPath: string;
    handler: (...args: unknown[]) => unknown;
  }> = [];

  for (const key of Object.getOwnPropertyNames(prototype)) {
    if (key === 'constructor') continue;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, key);
    if (!descriptor || typeof descriptor.value !== 'function') continue;

    const handler = descriptor.value as (...args: unknown[]) => unknown;
    const methodMeta = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
    const pathMeta = Reflect.getMetadata(PATH_METADATA, handler) as string | undefined;
    if (methodMeta === undefined) continue;

    const httpMethod = RequestMethod[methodMeta];
    const parts = [controllerPath, pathMeta ?? '']
      .map((part) => part.replace(/^\/+|\/+$/g, ''))
      .filter((part) => part.length > 0);
    const fullPath = `/${parts.join('/')}`;

    routes.push({
      controller: controllerClass,
      controllerName: controllerClass.name,
      methodName: key,
      httpMethod,
      fullPath,
      handler,
    });
  }

  return routes;
}

function collectAllAppModuleControllers(): Type<unknown>[] {
  const appImports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) as unknown[];
  const controllers: Type<unknown>[] = [];

  for (const imported of appImports) {
    if (typeof imported !== 'function') continue;
    const moduleControllers = Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, imported) as
      Type<unknown>[] | undefined;
    if (Array.isArray(moduleControllers)) {
      controllers.push(...moduleControllers);
    }
  }

  return controllers;
}

/**
 * Stage 4.1 Unit Tests cho `AgentAuditInterceptor`, phối hợp ghi lỗi Guard `401`/`403`/`429`
 * trên `AllExceptionsFilter` + `AgentTokensService.authenticatePat`, và ma trận `@AgentScope`
 * toàn bộ V1 Controllers theo `BR-031` (`T-404`, `FR-030`, `BR-031`, `NFR-018`, `test-plan.md` §2.5).
 */
describe('AgentAuditInterceptor, Filter Guard-Error Coordination & V1 @AgentScope Matrix (T-404)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('AgentAuditInterceptor', () => {
    it('bypasses VNPay IPN path and non-PAT (JWT / @Public()) requests without auditing', async () => {
      const { agentAuditService, save } = createAuditServiceHarness();
      const interceptor = new AgentAuditInterceptor(agentAuditService);

      // VNPay IPN bypassed even if authContext is PAT
      const ipnReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'POST',
        originalUrl: '/api/v1/payments/vnpay-ipn?vnp_TxnRef=123',
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const { context: ipnCtx } = createHttpExecutionContext(ipnReq, 200);
      const ipnResult = await lastValueFrom(
        interceptor.intercept(ipnCtx, { handle: () => of({ RspCode: '00', Message: 'OK' }) }),
      );
      expect(ipnResult).toEqual({ RspCode: '00', Message: 'OK' });

      // JWT mutating request bypassed on success and error
      const jwtReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'POST',
        path: '/api/v1/orders',
        authContext: { type: 'JWT' },
      };
      const { context: jwtCtx } = createHttpExecutionContext(jwtReq, 201);
      await expect(
        lastValueFrom(interceptor.intercept(jwtCtx, { handle: () => of({ id: ORDER_ID }) })),
      ).resolves.toEqual({ id: ORDER_ID });

      const jwtErr = new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
        message: 'Out of stock',
      });
      await expect(
        lastValueFrom(interceptor.intercept(jwtCtx, { handle: () => throwError(() => jwtErr) })),
      ).rejects.toBe(jwtErr);

      // @Public() request (no authContext) bypassed
      const publicReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'POST',
        url: '/api/v1/products/recommend',
      };
      const { context: pubCtx } = createHttpExecutionContext(publicReq, 200);
      await expect(
        lastValueFrom(interceptor.intercept(pubCtx, { handle: () => of([]) })),
      ).resolves.toEqual([]);

      expect(save).not.toHaveBeenCalled();
    });

    it('skips audit recording on successful PAT GET 200 requests while preserving payload (FR-030, NFR-018)', async () => {
      const { agentAuditService, save } = createAuditServiceHarness();
      const interceptor = new AgentAuditInterceptor(agentAuditService);

      const patGetReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/orders',
        headers: { 'x-mcp-tool': 'list_my_orders' },
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const payload = { data: [], meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } };
      const { context } = createHttpExecutionContext(patGetReq, 200);

      const output = await lastValueFrom(
        interceptor.intercept(context, { handle: () => of(payload) }),
      );

      expect(output).toBe(payload);
      expect(save).not.toHaveBeenCalled();
    });

    it.each([
      {
        method: 'POST',
        path: '/api/v1/orders',
        statusCode: 201,
        mcpTool: 'place_cod_order_from_plan',
        payload: { id: ORDER_ID, orderCode: 'PS-20261229-0001' },
        expectedResourceType: 'order',
        expectedResourceId: ORDER_ID,
      },
      {
        method: 'PATCH',
        path: `/api/v1/orders/${ORDER_ID}/cancel`,
        statusCode: 200,
        mcpTool: 'cancel_agent_order',
        payload: { id: ORDER_ID, status: 'CANCELLED' },
        expectedResourceType: 'order',
        expectedResourceId: ORDER_ID,
      },
      {
        method: 'DELETE',
        path: `/api/v1/wishlists/${ORDER_ID}`,
        statusCode: 200,
        mcpTool: 'manage_wishlist',
        payload: { removed: true },
        expectedResourceType: 'wishlist',
        expectedResourceId: ORDER_ID,
      },
    ])(
      'records audit log on successful PAT $method $path ($statusCode) with X-MCP-Tool header and preserves raw payload (FR-030, NFR-018)',
      async ({
        method,
        path,
        statusCode,
        mcpTool,
        payload,
        expectedResourceType,
        expectedResourceId,
      }) => {
        const { agentAuditService, create, save } = createAuditServiceHarness();
        const interceptor = new AgentAuditInterceptor(agentAuditService);

        const req: AgentAuditRequestLike & AuthenticatedRequest = {
          method,
          path,
          headers: {
            authorization: `Bearer ${RAW_PAT}`,
            'x-mcp-tool': `  ${mcpTool}  `,
          },
          authContext: { type: 'PAT', token: createPatPayload() },
        };
        const { context } = createHttpExecutionContext(req, statusCode);
        const next: CallHandler = { handle: () => of(payload) };

        const result = await lastValueFrom(interceptor.intercept(context, next));

        expect(result).toBe(payload);
        expect(save).toHaveBeenCalledTimes(1);
        const saved = create.mock.calls[0][0];
        expect(saved).toMatchObject({
          userId: USER_ID,
          tokenId: TOKEN_ID,
          tokenPrefix: 'ps_pat_aaaaaaaa',
          mcpTool,
          method,
          path,
          statusCode,
          errorCode: null,
          resourceType: expectedResourceType,
          resourceId: expectedResourceId,
        });
        expect(JSON.stringify(saved)).not.toContain(RAW_PAT);
      },
    );

    it('records audit log on PAT errors thrown in pipes/controllers/services (mutating errors and 401/403/429), skips PAT GET 404, and re-throws the original exception unchanged (FR-030, NFR-018)', async () => {
      const { agentAuditService, create, save } = createAuditServiceHarness();
      const interceptor = new AgentAuditInterceptor(agentAuditService);

      // Mutating error (409 INSUFFICIENT_STOCK) -> audited & rethrown
      const postReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'POST',
        path: '/api/v1/orders',
        headers: { 'x-mcp-tool': 'place_cod_order_from_plan' },
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const stockError = new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
        message: 'Không đủ tồn kho',
      });
      const { context: postCtx } = createHttpExecutionContext(postReq, 201);

      await expect(
        lastValueFrom(
          interceptor.intercept(postCtx, { handle: () => throwError(() => stockError) }),
        ),
      ).rejects.toBe(stockError);

      expect(save).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toMatchObject({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        mcpTool: 'place_cod_order_from_plan',
        method: 'POST',
        path: '/api/v1/orders',
        statusCode: 409,
        errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
        resourceType: 'order',
      });

      // PAT GET 404 -> NOT audited, still rethrown
      const getNotFoundReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: `/api/v1/orders/${ORDER_ID}`,
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const notFoundError = new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Not found',
      });
      const { context: getCtx } = createHttpExecutionContext(getNotFoundReq, 200);

      await expect(
        lastValueFrom(
          interceptor.intercept(getCtx, { handle: () => throwError(() => notFoundError) }),
        ),
      ).rejects.toBe(notFoundError);
      expect(save).toHaveBeenCalledTimes(1);

      // PAT GET 403 thrown inside controller/service -> audited & rethrown
      const getForbiddenReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/orders',
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const forbiddenErr = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.FORBIDDEN,
        message: 'Forbidden',
      });
      const { context: forbiddenCtx } = createHttpExecutionContext(getForbiddenReq, 200);

      await expect(
        lastValueFrom(
          interceptor.intercept(forbiddenCtx, { handle: () => throwError(() => forbiddenErr) }),
        ),
      ).rejects.toBe(forbiddenErr);
      expect(save).toHaveBeenCalledTimes(2);
    });

    it('remains fail-safe when AgentAuditService fails on success or error path without breaking primary response/exception (NFR-018)', async () => {
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

      // Case 1: shouldAudit throws synchronously on success path
      const throwingShouldAuditService = {
        shouldAudit: jest
          .fn()
          .mockImplementationOnce(() => {
            throw new Error('shouldAudit exploded');
          })
          .mockImplementationOnce(() => {
            throw new Error('shouldAudit failed again');
          }),
        recordSuccessFromRequest: jest.fn(),
        extractErrorInfo: jest.fn(),
        recordExceptionFromRequest: jest.fn(),
      } as unknown as AgentAuditService;
      const interceptor1 = new AgentAuditInterceptor(throwingShouldAuditService);

      const req1: AgentAuditRequestLike & AuthenticatedRequest = {
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const { context: ctx1 } = createHttpExecutionContext(req1, 200);
      await expect(
        lastValueFrom(interceptor1.intercept(ctx1, { handle: () => of({ ok: 1 }) })),
      ).resolves.toEqual({ ok: 1 });
      await expect(
        lastValueFrom(interceptor1.intercept(ctx1, { handle: () => of({ ok: 2 }) })),
      ).resolves.toEqual({ ok: 2 });

      // Case 2: recordSuccessFromRequest rejects & recordExceptionFromRequest rejects
      const rejectingAuditService = {
        shouldAudit: jest.fn().mockReturnValue(true),
        recordSuccessFromRequest: jest
          .fn()
          .mockRejectedValueOnce(new Error('DB write failed'))
          .mockRejectedValueOnce('raw-reject'),
        extractErrorInfo: jest.fn().mockReturnValue({
          statusCode: 403,
          errorCode: ERROR_CODES.AGENT_ORDER_AMOUNT_EXCEEDED,
          message: 'Exceeded',
        }),
        recordExceptionFromRequest: jest
          .fn()
          .mockRejectedValueOnce(new Error('Audit error write failed'))
          .mockRejectedValueOnce('raw-error-reject'),
      } as unknown as AgentAuditService;
      const interceptor2 = new AgentAuditInterceptor(rejectingAuditService);

      const req2: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'POST',
        path: '/api/v1/orders',
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const { context: ctx2 } = createHttpExecutionContext(req2, 201);
      await expect(
        lastValueFrom(interceptor2.intercept(ctx2, { handle: () => of({ id: ORDER_ID }) })),
      ).resolves.toEqual({ id: ORDER_ID });
      await expect(
        lastValueFrom(interceptor2.intercept(ctx2, { handle: () => of({ id: ORDER_ID }) })),
      ).resolves.toEqual({ id: ORDER_ID });

      const businessErr = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_ORDER_AMOUNT_EXCEEDED,
        message: 'Exceeded',
      });
      await expect(
        lastValueFrom(
          interceptor2.intercept(ctx2, { handle: () => throwError(() => businessErr) }),
        ),
      ).rejects.toBe(businessErr);
      await expect(
        lastValueFrom(
          interceptor2.intercept(ctx2, { handle: () => throwError(() => businessErr) }),
        ),
      ).rejects.toBe(businessErr);

      expect(loggerErrorSpy).toHaveBeenCalledTimes(6);
    });

    it('calls touchLastUsedAtIfStale after handler completion for PAT GET 200, POST 201, and handler errors, but not for JWT or VNPay IPN', async () => {
      const { agentAuditService } = createAuditServiceHarness();
      const touchLastUsedAtIfStale = jest.fn();
      const agentTokensService = {
        touchLastUsedAtIfStale,
      } as unknown as AgentTokensService;
      const interceptor = new AgentAuditInterceptor(agentAuditService, agentTokensService);
      const lastUsedAt = new Date('2026-12-29T09:00:00.000Z');
      const patToken = createPatPayload({ lastUsedAt });

      // 1. PAT GET 200 -> skips audit, still touches lastUsedAtIfStale
      const getCtx = createHttpExecutionContext(
        { method: 'GET', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        200,
      ).context;
      await lastValueFrom(interceptor.intercept(getCtx, { handle: () => of({ data: [] }) }));
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(1, patToken.id, lastUsedAt);

      // 2. PAT POST 201 -> audits and touches lastUsedAtIfStale
      const postCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        201,
      ).context;
      await lastValueFrom(interceptor.intercept(postCtx, { handle: () => of({ id: ORDER_ID }) }));
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(2, patToken.id, lastUsedAt);

      // 3. PAT handler error -> touches lastUsedAtIfStale
      const errCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        201,
      ).context;
      await expect(
        lastValueFrom(
          interceptor.intercept(errCtx, {
            handle: () =>
              throwError(
                () =>
                  new AppException({
                    statusCode: HttpStatus.CONFLICT,
                    errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
                    message: 'Out of stock',
                  }),
              ),
          }),
        ),
      ).rejects.toBeInstanceOf(AppException);
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(3, patToken.id, lastUsedAt);

      // 4. JWT & VNPay IPN -> never touch
      const jwtCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'JWT' } },
        201,
      ).context;
      await lastValueFrom(interceptor.intercept(jwtCtx, { handle: () => of({ id: ORDER_ID }) }));

      const ipnCtx = createHttpExecutionContext(
        {
          method: 'GET',
          path: '/api/v1/payments/vnpay-ipn',
          authContext: { type: 'PAT', token: patToken },
        },
        200,
      ).context;
      await lastValueFrom(
        interceptor.intercept(ipnCtx, { handle: () => of({ RspCode: '00', Message: 'OK' }) }),
      );
      expect(touchLastUsedAtIfStale).toHaveBeenCalledTimes(3);
    });
  });

  describe('AllExceptionsFilter + Guard 401/403/429 Audit Coordination', () => {
    it('records 403 AGENT_SCOPE_DENIED (AgentScopeGuard), 429 TOO_MANY_REQUESTS (AgentRateLimitGuard), and 403 FORBIDDEN (RolesGuard) for PAT requests even on GET routes before sending JSON response (FR-030, NFR-018, IT-05)', async () => {
      const { agentAuditService, create, save } = createAuditServiceHarness();
      const filter = new AllExceptionsFilter(agentAuditService);

      // 1. AgentScopeGuard throws 403 AGENT_SCOPE_DENIED on GET /api/v1/agent-tokens
      const callOrder: string[] = [];
      save.mockImplementationOnce(async (entity: AgentAuditLog) => {
        await Promise.resolve();
        callOrder.push('audit-saved');
        return entity;
      });

      const scopeGuard = new AgentScopeGuard(new Reflector());
      const scopeReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/agent-tokens',
        headers: { 'x-mcp-tool': 'forbidden_tool' },
        authContext: { type: 'PAT', token: createPatPayload({ scopes: [AgentScope.READ] }) },
      };
      const findAllHandler = Object.getOwnPropertyDescriptor(
        AgentTokensController.prototype,
        'findAll',
      )?.value as (...args: unknown[]) => unknown;
      const { context: guardCtx } = createHttpExecutionContext(
        scopeReq,
        200,
        findAllHandler,
        AgentTokensController,
      );

      let scopeError: unknown;
      try {
        scopeGuard.canActivate(guardCtx);
      } catch (error: unknown) {
        scopeError = error;
      }
      expect(scopeError).toBeInstanceOf(AppException);

      const {
        host: scopeHost,
        statusFn: scopeStatus,
        jsonFn: scopeJson,
      } = createFilterHost(scopeReq);
      scopeJson.mockImplementationOnce(() => {
        callOrder.push('response-sent');
      });

      filter.catch(scopeError, scopeHost);
      await flushMicrotasks();

      expect(callOrder).toEqual(['audit-saved', 'response-sent']);
      expect(save).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toMatchObject({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_aaaaaaaa',
        mcpTool: 'forbidden_tool',
        method: 'GET',
        path: '/api/v1/agent-tokens',
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        resourceType: 'agent_token',
      });
      expect(scopeStatus).toHaveBeenCalledWith(403);
      expect(scopeJson).toHaveBeenCalledWith({
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Agent token không được phép truy cập endpoint này',
        details: null,
      });

      // 2. AgentRateLimitGuard throws 429 TOO_MANY_REQUESTS on GET /api/v1/orders
      const configService = {
        get: jest.fn().mockReturnValue(1),
      } as unknown as ConfigService;
      const rateLimitGuard = new AgentRateLimitGuard(configService);
      const rateReq1: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/orders',
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const rateReq2: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/orders',
        headers: { 'x-mcp-tool': 'list_my_orders' },
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      expect(rateLimitGuard.canActivate(createHttpExecutionContext(rateReq1).context)).toBe(true);

      let rateError: unknown;
      try {
        rateLimitGuard.canActivate(createHttpExecutionContext(rateReq2).context);
      } catch (error: unknown) {
        rateError = error;
      }
      expect(rateError).toBeInstanceOf(AppException);

      const { host: rateHost, statusFn: rateStatus, jsonFn: rateJson } = createFilterHost(rateReq2);
      filter.catch(rateError, rateHost);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(2);
      expect(create.mock.calls[1][0]).toMatchObject({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        mcpTool: 'list_my_orders',
        method: 'GET',
        path: '/api/v1/orders',
        statusCode: 429,
        errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
        resourceType: 'order',
      });
      expect(rateStatus).toHaveBeenCalledWith(429);
      expect(rateJson).toHaveBeenCalledWith(
        expect.objectContaining({
          statusCode: 429,
          errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
        }),
      );

      // 3. RolesGuard throws 403 FORBIDDEN on PAT request
      const rolesGuard = new RolesGuard(new Reflector());
      const adminFindAllHandler = Object.getOwnPropertyDescriptor(
        AdminOrdersController.prototype,
        'findAll',
      )?.value as (...args: unknown[]) => unknown;
      const roleReq: AgentAuditRequestLike & AuthenticatedRequest = {
        method: 'GET',
        path: '/api/v1/admin/orders',
        user: { sub: USER_ID, email: 'customer@plantshop.vn', role: UserRole.CUSTOMER },
        authContext: { type: 'PAT', token: createPatPayload() },
      };

      let roleError: unknown;
      try {
        rolesGuard.canActivate(
          createHttpExecutionContext(roleReq, 200, adminFindAllHandler, AdminOrdersController)
            .context,
        );
      } catch (error: unknown) {
        roleError = error;
      }
      const { host: roleHost, statusFn: roleStatus } = createFilterHost(roleReq);
      filter.catch(roleError, roleHost);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(3);
      expect(create.mock.calls[2][0]).toMatchObject({
        statusCode: 403,
        errorCode: ERROR_CODES.FORBIDDEN,
        resourceType: 'order',
      });
      expect(roleStatus).toHaveBeenCalledWith(403);
    });

    it('records 401 INVALID_AGENT_TOKEN for revoked/expired PAT and 403 FORBIDDEN for ADMIN PAT via attached exception actor from AgentTokensService.authenticatePat without leaking actor info in response JSON (FR-030, NFR-018)', async () => {
      const repoFindOne = jest.fn();
      const agentTokenRepo = {
        findOne: repoFindOne,
        update: jest.fn(),
      } as unknown as Repository<AgentToken>;
      const tokensService = new AgentTokensService(
        agentTokenRepo,
        {} as unknown as DataSource,
        { get: jest.fn() } as unknown as ConfigService,
      );

      const { agentAuditService, create, save } = createAuditServiceHarness();
      const filter = new AllExceptionsFilter(agentAuditService);

      // 1. Revoked PAT -> 401 INVALID_AGENT_TOKEN audited with attached actor
      repoFindOne.mockResolvedValueOnce(
        createMockAgentTokenEntity({
          revokedAt: new Date('2026-12-28T00:00:00.000Z'),
        }),
      );
      let revokedError: unknown;
      try {
        await tokensService.authenticatePat(RAW_PAT);
      } catch (error: unknown) {
        revokedError = error;
      }

      const revokedReq: AgentAuditRequestLike & { path: string } = {
        method: 'GET',
        path: '/api/v1/orders',
        headers: { 'x-mcp-tool': 'list_my_orders' },
      };
      const {
        host: revokedHost,
        statusFn: revokedStatus,
        jsonFn: revokedJson,
      } = createFilterHost(revokedReq);
      filter.catch(revokedError, revokedHost);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(1);
      expect(create.mock.calls[0][0]).toMatchObject({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_aaaaaaaa',
        mcpTool: 'list_my_orders',
        method: 'GET',
        path: '/api/v1/orders',
        statusCode: 401,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
      });
      expect(revokedStatus).toHaveBeenCalledWith(401);
      const revokedResponse = revokedJson.mock.calls[0][0];
      expect(revokedResponse).toEqual({
        statusCode: 401,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
        message: 'Agent token không hợp lệ, đã bị thu hồi hoặc đã hết hạn',
        details: null,
      });
      expect(JSON.stringify(revokedResponse)).not.toContain(USER_ID);
      expect(JSON.stringify(revokedResponse)).not.toContain(TOKEN_ID);
      expect(JSON.stringify(revokedResponse)).not.toContain(RAW_PAT);

      // 2. Expired PAT (with token.userId empty fallback to token.user.id) -> 401 INVALID_AGENT_TOKEN audited
      repoFindOne.mockResolvedValueOnce(
        createMockAgentTokenEntity({
          userId: '',
          expiresAt: new Date('2020-01-01T00:00:00.000Z'),
        }),
      );
      let expiredError: unknown;
      try {
        await tokensService.authenticatePat(RAW_PAT);
      } catch (error: unknown) {
        expiredError = error;
      }
      const expiredReq: AgentAuditRequestLike & { path: string } = {
        method: 'POST',
        path: '/api/v1/orders',
      };
      const { host: expiredHost, statusFn: expiredStatus } = createFilterHost(expiredReq);
      filter.catch(expiredError, expiredHost);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(2);
      expect(create.mock.calls[1][0]).toMatchObject({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        statusCode: 401,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
      });
      expect(expiredStatus).toHaveBeenCalledWith(401);

      // 3. ADMIN PAT -> 403 FORBIDDEN audited with attached actor
      const adminUser = createMockUser({
        id: ADMIN_ID,
        email: 'admin@plantshop.vn',
        role: UserRole.ADMIN,
      });
      repoFindOne.mockResolvedValueOnce(
        createMockAgentTokenEntity({
          userId: '',
          user: adminUser,
        }),
      );
      let adminError: unknown;
      try {
        await tokensService.authenticatePat(RAW_PAT);
      } catch (error: unknown) {
        adminError = error;
      }
      const adminReq: AgentAuditRequestLike & { path: string } = {
        method: 'GET',
        path: '/api/v1/users/me',
      };
      const {
        host: adminHost,
        statusFn: adminStatus,
        jsonFn: adminJson,
      } = createFilterHost(adminReq);
      filter.catch(adminError, adminHost);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(3);
      expect(create.mock.calls[2][0]).toMatchObject({
        userId: ADMIN_ID,
        tokenId: TOKEN_ID,
        statusCode: 403,
        errorCode: ERROR_CODES.FORBIDDEN,
      });
      expect(adminStatus).toHaveBeenCalledWith(403);
      expect(JSON.stringify(adminJson.mock.calls[0][0])).not.toContain(ADMIN_ID);
      expect(JSON.stringify(adminJson.mock.calls[0][0])).not.toContain(TOKEN_ID);
    });

    it('skips audit recording for unknown/forged PAT when user_id cannot be resolved, and for JWT/@Public() errors (NFR-018)', async () => {
      const repoFindOne = jest.fn().mockResolvedValueOnce(null);
      const tokensService = new AgentTokensService(
        { findOne: repoFindOne, update: jest.fn() } as unknown as Repository<AgentToken>,
        {} as unknown as DataSource,
        { get: jest.fn() } as unknown as ConfigService,
      );
      const { agentAuditService, save } = createAuditServiceHarness();
      const filter = new AllExceptionsFilter(agentAuditService);

      // Forged/unknown PAT -> no DB row -> no user_id -> skip audit & respond synchronously
      let unknownPatError: unknown;
      try {
        await tokensService.authenticatePat(RAW_PAT);
      } catch (error: unknown) {
        unknownPatError = error;
      }
      const unknownReq: AgentAuditRequestLike & { path: string } = {
        method: 'GET',
        path: '/api/v1/orders',
      };
      const { host: unknownHost, statusFn: unknownStatus } = createFilterHost(unknownReq);
      filter.catch(unknownPatError, unknownHost);
      expect(unknownStatus).toHaveBeenCalledWith(401);

      // JWT 403 error -> skip audit & respond synchronously
      const jwtReq: AgentAuditRequestLike & { path: string } = {
        method: 'POST',
        path: '/api/v1/admin/products',
        authContext: { type: 'JWT' },
      };
      const { host: jwtHost, statusFn: jwtStatus } = createFilterHost(jwtReq);
      filter.catch(
        new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: ERROR_CODES.FORBIDDEN,
          message: 'Forbidden',
        }),
        jwtHost,
      );
      expect(jwtStatus).toHaveBeenCalledWith(403);

      // Public route 401 -> skip audit & respond synchronously
      const publicReq: AgentAuditRequestLike & { path: string } = {
        method: 'POST',
        path: '/api/v1/auth/login',
      };
      const { host: pubHost, statusFn: pubStatus } = createFilterHost(publicReq);
      filter.catch(
        new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          errorCode: ERROR_CODES.INVALID_CREDENTIALS,
          message: 'Invalid credentials',
        }),
        pubHost,
      );
      expect(pubStatus).toHaveBeenCalledWith(401);

      expect(save).not.toHaveBeenCalled();
    });

    it('prevents double-logging when AgentAuditInterceptor already recorded an error on the same request (NFR-018)', async () => {
      const { agentAuditService, save } = createAuditServiceHarness();
      const interceptor = new AgentAuditInterceptor(agentAuditService);
      const filter = new AllExceptionsFilter(agentAuditService);

      const req: AgentAuditRequestLike & AuthenticatedRequest & { path: string } = {
        method: 'POST',
        path: '/api/v1/orders',
        headers: { 'x-mcp-tool': 'place_cod_order_from_plan' },
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const serviceError = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_PAYMENT_METHOD_NOT_ALLOWED,
        message: 'Agent chỉ được đặt đơn COD',
      });

      const { context } = createHttpExecutionContext(req, 201);
      let caughtFromInterceptor: unknown;
      try {
        await lastValueFrom(
          interceptor.intercept(context, { handle: () => throwError(() => serviceError) }),
        );
      } catch (error: unknown) {
        caughtFromInterceptor = error;
      }
      expect(caughtFromInterceptor).toBe(serviceError);
      expect(save).toHaveBeenCalledTimes(1);

      // Now pass the EXACT same request + re-thrown error to AllExceptionsFilter
      const { host, statusFn, jsonFn } = createFilterHost(req);
      filter.catch(caughtFromInterceptor, host);
      await flushMicrotasks();

      expect(save).toHaveBeenCalledTimes(1);
      expect(statusFn).toHaveBeenCalledWith(403);
      expect(jsonFn).toHaveBeenCalledWith({
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_PAYMENT_METHOD_NOT_ALLOWED,
        message: 'Agent chỉ được đặt đơn COD',
        details: null,
      });
    });

    it('still sends standardized HTTP error JSON if audit recording throws unexpectedly (fail-safe) and keeps synchronous behavior when AgentAuditService is not injected', async () => {
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
      const errorToThrow = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
      });

      // 1. shouldAuditException throws synchronously -> responds synchronously
      const badShouldAuditService = {
        shouldAuditException: jest
          .fn()
          .mockImplementationOnce(() => {
            throw new Error('shouldAuditException sync failure');
          })
          .mockImplementationOnce(() => {
            throw new Error('shouldAuditException repeated failure');
          }),
        recordExceptionFromRequest: jest.fn(),
      } as unknown as AgentAuditService;
      const filter1 = new AllExceptionsFilter(badShouldAuditService);
      const req1: AgentAuditRequestLike & { path: string } = {
        method: 'GET',
        path: '/api/v1/agent-tokens',
        authContext: { type: 'PAT', token: createPatPayload() },
      };
      const { host: host1, statusFn: status1, jsonFn: json1 } = createFilterHost(req1);
      filter1.catch(errorToThrow, host1);
      expect(status1).toHaveBeenCalledWith(403);
      expect(json1).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 403, errorCode: ERROR_CODES.AGENT_SCOPE_DENIED }),
      );
      filter1.catch(errorToThrow, host1);
      expect(status1).toHaveBeenCalledTimes(2);

      // 2. recordExceptionFromRequest rejects asynchronously (Error & non-Error) -> still sends JSON
      const asyncFailService = {
        shouldAuditException: jest.fn().mockReturnValue(true),
        recordExceptionFromRequest: jest
          .fn()
          .mockRejectedValueOnce(new Error('DB rejected'))
          .mockRejectedValueOnce('raw-reject'),
      } as unknown as AgentAuditService;
      const filter2 = new AllExceptionsFilter(asyncFailService);
      const { host: host2, statusFn: status2, jsonFn: json2 } = createFilterHost(req1);
      filter2.catch(errorToThrow, host2);
      filter2.catch(errorToThrow, host2);
      await flushMicrotasks();
      expect(status2).toHaveBeenCalledTimes(2);
      expect(json2).toHaveBeenCalledTimes(2);

      // 3. recordExceptionFromRequest throws synchronously -> falls through to res.json
      const syncThrowService = {
        shouldAuditException: jest.fn().mockReturnValue(true),
        recordExceptionFromRequest: jest
          .fn()
          .mockImplementationOnce(() => {
            throw new Error('sync record failure');
          })
          .mockImplementationOnce(() => {
            throw new Error('repeated sync record failure');
          }),
      } as unknown as AgentAuditService;
      const filter3 = new AllExceptionsFilter(syncThrowService);
      const { host: host3, statusFn: status3, jsonFn: json3 } = createFilterHost(req1);
      filter3.catch(errorToThrow, host3);
      filter3.catch(errorToThrow, host3);
      expect(status3).toHaveBeenCalledTimes(2);
      expect(json3).toHaveBeenCalledTimes(2);

      // 4. Filter without AgentAuditService injected -> remains completely synchronous
      const plainFilter = new AllExceptionsFilter();
      const { host: host4, statusFn: status4, jsonFn: json4 } = createFilterHost(req1);
      plainFilter.catch(errorToThrow, host4);
      expect(status4).toHaveBeenCalledWith(403);
      expect(json4).toHaveBeenCalledWith({
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
        details: null,
      });

      expect(loggerErrorSpy).toHaveBeenCalledTimes(6);
    });

    it('calls touchLastUsedAtIfStale after handler completion for PAT GET 200, POST 201, and handler errors, but not for JWT or VNPay IPN', async () => {
      const { agentAuditService } = createAuditServiceHarness();
      const touchLastUsedAtIfStale = jest.fn();
      const agentTokensService = {
        touchLastUsedAtIfStale,
      } as unknown as AgentTokensService;
      const interceptor = new AgentAuditInterceptor(agentAuditService, agentTokensService);
      const lastUsedAt = new Date('2026-12-29T09:00:00.000Z');
      const patToken = createPatPayload({ lastUsedAt });

      // 1. PAT GET 200 -> skips audit, still touches lastUsedAtIfStale
      const getCtx = createHttpExecutionContext(
        { method: 'GET', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        200,
      ).context;
      await lastValueFrom(interceptor.intercept(getCtx, { handle: () => of({ data: [] }) }));
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(1, patToken.id, lastUsedAt);

      // 2. PAT POST 201 -> audits and touches lastUsedAtIfStale
      const postCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        201,
      ).context;
      await lastValueFrom(interceptor.intercept(postCtx, { handle: () => of({ id: ORDER_ID }) }));
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(2, patToken.id, lastUsedAt);

      // 3. PAT handler error -> touches lastUsedAtIfStale
      const errCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'PAT', token: patToken } },
        201,
      ).context;
      await expect(
        lastValueFrom(
          interceptor.intercept(errCtx, {
            handle: () =>
              throwError(
                () =>
                  new AppException({
                    statusCode: HttpStatus.CONFLICT,
                    errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
                    message: 'Out of stock',
                  }),
              ),
          }),
        ),
      ).rejects.toBeInstanceOf(AppException);
      expect(touchLastUsedAtIfStale).toHaveBeenNthCalledWith(3, patToken.id, lastUsedAt);

      // 4. JWT & VNPay IPN -> never touch
      const jwtCtx = createHttpExecutionContext(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'JWT' } },
        201,
      ).context;
      await lastValueFrom(interceptor.intercept(jwtCtx, { handle: () => of({ id: ORDER_ID }) }));

      const ipnCtx = createHttpExecutionContext(
        {
          method: 'GET',
          path: '/api/v1/payments/vnpay-ipn',
          authContext: { type: 'PAT', token: patToken },
        },
        200,
      ).context;
      await lastValueFrom(
        interceptor.intercept(ipnCtx, { handle: () => of({ RspCode: '00', Message: 'OK' }) }),
      );
      expect(touchLastUsedAtIfStale).toHaveBeenCalledTimes(3);
    });
  });

  describe('V1 Controllers @AgentScope Matrix (BR-031, Default-Deny)', () => {
    const reflector = new Reflector();

    const EXPECTED_V1_SCOPED_ROUTES: Record<string, AgentScopeValue> = {
      // 5 V1 read endpoints
      'GET /users/me': AgentScope.READ,
      'GET /orders': AgentScope.READ,
      'GET /orders/:id': AgentScope.READ,
      'GET /wishlists': AgentScope.READ,
      'GET /notifications': AgentScope.READ,
      // 3 Shopping Plans read endpoints (T-405)
      'GET /shopping-plans': AgentScope.READ,
      'GET /shopping-plans/:id': AgentScope.READ,
      'GET /shopping-plans/:id/checkout-preview': AgentScope.READ,
      // 3 Care Plans read endpoints (T-410)
      'GET /care-plans': AgentScope.READ,
      'GET /care-plans/due': AgentScope.READ,
      'GET /care-plans/:id': AgentScope.READ,
      // 3 V1 plan endpoints
      'POST /wishlists/:productId': AgentScope.PLAN,
      'DELETE /wishlists/:productId': AgentScope.PLAN,
      'PATCH /notifications/:id/read': AgentScope.PLAN,
      // 3 Shopping Plans plan endpoints (T-405)
      'POST /shopping-plans': AgentScope.PLAN,
      'PATCH /shopping-plans/:id': AgentScope.PLAN,
      'PATCH /shopping-plans/:id/archive': AgentScope.PLAN,
      // 4 Care Plans plan endpoints (T-410)
      'POST /care-plans': AgentScope.PLAN,
      'PATCH /care-plans/:id': AgentScope.PLAN,
      'DELETE /care-plans/:id': AgentScope.PLAN,
      'POST /care-plans/:id/logs': AgentScope.PLAN,
      // 2 V1 order endpoints
      'POST /orders': AgentScope.ORDER,
      'PATCH /orders/:id/cancel': AgentScope.ORDER,
    };

    const EXPECTED_APP_CONTROLLERS: Type<unknown>[] = [
      HealthController,
      UsersController,
      AuthController,
      CategoriesController,
      AdminCategoriesController,
      UploadsController,
      ProductsController,
      AdminProductsController,
      OrdersController,
      AdminOrdersController,
      ReviewsController,
      ProductReviewsController,
      AdminReviewsController,
      WishlistsController,
      NotificationsController,
      PaymentsController,
      AgentAuditController,
      AgentTokensController,
      ShoppingPlansController,
      CarePlansController,
      LlmsController,
    ];

    it.each([
      { controller: UsersController, method: 'getMe', route: 'GET /users/me' },
      { controller: OrdersController, method: 'findAll', route: 'GET /orders' },
      { controller: OrdersController, method: 'findOne', route: 'GET /orders/:id' },
      { controller: WishlistsController, method: 'findAll', route: 'GET /wishlists' },
      { controller: NotificationsController, method: 'findAll', route: 'GET /notifications' },
    ])(
      'annotates V1 read endpoint $route ($controller.name.$method) with @AgentScope(read) (BR-031)',
      ({ controller, method }) => {
        const handler = Object.getOwnPropertyDescriptor(controller.prototype, method)?.value as (
          ...args: unknown[]
        ) => unknown;
        const resolvedScope = reflector.getAllAndOverride<AgentScopeValue | undefined>(
          AGENT_SCOPE_KEY,
          [handler, controller],
        );
        expect(resolvedScope).toBe(AgentScope.READ);

        const guard = new AgentScopeGuard(reflector);
        const readPatReq: AuthenticatedRequest = {
          authContext: { type: 'PAT', token: createPatPayload({ scopes: [AgentScope.READ] }) },
        };
        expect(
          guard.canActivate(
            createHttpExecutionContext(readPatReq, 200, handler, controller).context,
          ),
        ).toBe(true);
      },
    );

    it.each([
      { controller: WishlistsController, method: 'add', route: 'POST /wishlists/:productId' },
      { controller: WishlistsController, method: 'remove', route: 'DELETE /wishlists/:productId' },
      {
        controller: NotificationsController,
        method: 'markAsRead',
        route: 'PATCH /notifications/:id/read',
      },
    ])(
      'annotates V1 plan endpoint $route ($controller.name.$method) with @AgentScope(plan) and blocks read-only PAT (BR-031)',
      ({ controller, method }) => {
        const handler = Object.getOwnPropertyDescriptor(controller.prototype, method)?.value as (
          ...args: unknown[]
        ) => unknown;
        const resolvedScope = reflector.getAllAndOverride<AgentScopeValue | undefined>(
          AGENT_SCOPE_KEY,
          [handler, controller],
        );
        expect(resolvedScope).toBe(AgentScope.PLAN);

        const guard = new AgentScopeGuard(reflector);
        const planPatReq: AuthenticatedRequest = {
          authContext: { type: 'PAT', token: createPatPayload({ scopes: [AgentScope.PLAN] }) },
        };
        expect(
          guard.canActivate(
            createHttpExecutionContext(planPatReq, 200, handler, controller).context,
          ),
        ).toBe(true);

        const readOnlyPatReq: AuthenticatedRequest = {
          authContext: { type: 'PAT', token: createPatPayload({ scopes: [AgentScope.READ] }) },
        };
        expect(() =>
          guard.canActivate(
            createHttpExecutionContext(readOnlyPatReq, 200, handler, controller).context,
          ),
        ).toThrow(AppException);
      },
    );

    it.each([
      { controller: OrdersController, method: 'create', route: 'POST /orders' },
      { controller: OrdersController, method: 'cancel', route: 'PATCH /orders/:id/cancel' },
    ])(
      'annotates V1 order endpoint $route ($controller.name.$method) with @AgentScope(order) and blocks read+plan PAT (BR-031)',
      ({ controller, method }) => {
        const handler = Object.getOwnPropertyDescriptor(controller.prototype, method)?.value as (
          ...args: unknown[]
        ) => unknown;
        const resolvedScope = reflector.getAllAndOverride<AgentScopeValue | undefined>(
          AGENT_SCOPE_KEY,
          [handler, controller],
        );
        expect(resolvedScope).toBe(AgentScope.ORDER);

        const guard = new AgentScopeGuard(reflector);
        const orderPatReq: AuthenticatedRequest = {
          authContext: { type: 'PAT', token: createPatPayload({ scopes: [AgentScope.ORDER] }) },
        };
        expect(
          guard.canActivate(
            createHttpExecutionContext(orderPatReq, 200, handler, controller).context,
          ),
        ).toBe(true);

        const nonOrderPatReq: AuthenticatedRequest = {
          authContext: {
            type: 'PAT',
            token: createPatPayload({ scopes: [AgentScope.READ, AgentScope.PLAN] }),
          },
        };
        expect(() =>
          guard.canActivate(
            createHttpExecutionContext(nonOrderPatReq, 200, handler, controller).context,
          ),
        ).toThrow(AppException);
      },
    );

    it('keeps @AgentScope undefined (Default-Deny) on EVERY forbidden and @Public() V1 route across all 18 controllers registered in AppModule (BR-031, NFR-016)', () => {
      const registeredControllers = collectAllAppModuleControllers();
      expect(new Set(registeredControllers)).toEqual(new Set(EXPECTED_APP_CONTROLLERS));

      const guard = new AgentScopeGuard(reflector);
      const fullScopePatReq: AuthenticatedRequest = {
        authContext: {
          type: 'PAT',
          token: createPatPayload({
            scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
          }),
        },
      };

      const discoveredScopedRoutes: Record<string, AgentScopeValue> = {};
      const forbiddenProtectedRouteKeys: string[] = [];
      const publicRouteKeys: string[] = [];

      for (const controller of registeredControllers) {
        // No V1 controller should set class-level @AgentScope (prevents accidental scope bleed)
        expect(Reflect.getMetadata(AGENT_SCOPE_KEY, controller)).toBeUndefined();

        for (const route of collectControllerRoutes(controller)) {
          const routeKey = `${route.httpMethod} ${route.fullPath}`;
          const scopeMeta = reflector.getAllAndOverride<AgentScopeValue | undefined>(
            AGENT_SCOPE_KEY,
            [route.handler, controller],
          );
          const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
            route.handler,
            controller,
          ]);

          if (scopeMeta !== undefined) {
            discoveredScopedRoutes[routeKey] = scopeMeta;
            expect(isPublic).not.toBe(true);
          } else if (isPublic) {
            publicRouteKeys.push(routeKey);
          } else {
            forbiddenProtectedRouteKeys.push(routeKey);

            // Even a PAT with ALL 3 scopes MUST be rejected with 403 AGENT_SCOPE_DENIED
            let caught: unknown;
            try {
              guard.canActivate(
                createHttpExecutionContext(fullScopePatReq, 200, route.handler, controller).context,
              );
            } catch (error: unknown) {
              caught = error;
            }
            expect(caught).toBeInstanceOf(AppException);
            const appError = caught as AppException;
            expect(appError.getStatus()).toBe(HttpStatus.FORBIDDEN);
            expect(appError.errorCode).toBe(ERROR_CODES.AGENT_SCOPE_DENIED);
          }
        }
      }

      // Exact 1-to-1 match with BR-031 V1 matrix (exact 10 routes, no extra, no missing)
      expect(discoveredScopedRoutes).toEqual(EXPECTED_V1_SCOPED_ROUTES);

      // Explicitly assert every forbidden protected group is covered and denied
      expect(forbiddenProtectedRouteKeys).toEqual(
        expect.arrayContaining([
          'POST /auth/verify-email/request',
          'POST /agent-tokens',
          'GET /agent-tokens',
          'DELETE /agent-tokens/:id',
          'GET /agent-tokens/audit-logs',
          'POST /reviews',
          'GET /admin/categories',
          'POST /admin/categories',
          'PATCH /admin/categories/:id',
          'DELETE /admin/categories/:id',
          'GET /admin/products',
          'GET /admin/products/:id',
          'POST /admin/products',
          'PATCH /admin/products/:id',
          'PATCH /admin/products/:id/stock',
          'GET /admin/orders',
          'GET /admin/orders/:id',
          'PATCH /admin/orders/:id/status',
          'PATCH /admin/orders/:id/confirm-refund',
          'GET /admin/reviews',
          'PATCH /admin/reviews/:id/status',
          'POST /uploads/products',
        ]),
      );

      // Explicitly assert @Public() groups (/health, catalog, /auth public, /payments/*) have no @AgentScope
      expect(publicRouteKeys).toEqual(
        expect.arrayContaining([
          'GET /health',
          'GET /categories',
          'GET /products',
          'POST /products/recommend',
          'GET /products/:id',
          'GET /products/:id/reviews',
          'POST /auth/register',
          'POST /auth/login',
          'POST /auth/refresh',
          'POST /auth/logout',
          'POST /auth/google',
          'GET /auth/verify-email',
          'GET /payments/vnpay-return',
          'GET /payments/vnpay-ipn',
        ]),
      );
    });
  });
});
