import { LessThan } from 'typeorm';
import { ERROR_CODES } from '../src/common/constants/error-codes';
import {
  AgentScope,
  CareActionType,
  LightRequirement,
  NotificationType,
  OrderStatus,
  PaymentMethod,
  ProductType,
  ShoppingPlanStatus,
  UserRole,
} from '../src/common/enums/database.enums';
import type { ApiErrorResponse } from '../src/common/filters/all-exceptions.filter';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import type { AgentAuditLogItemResponseDto } from '../src/modules/agent-audit/dto/agent-audit-log-response.dto';
import type {
  AgentTokenListItemResponseDto,
  CreateAgentTokenResponseDto,
} from '../src/modules/agent-tokens/dto/agent-token-response.dto';
import { AgentToken } from '../src/modules/agent-tokens/entities/agent-token.entity';
import type {
  CarePlanResponseDto,
  CreateCareLogResponseDto,
} from '../src/modules/care-plans/dto/care-plan-response.dto';
import { Notification } from '../src/modules/notifications/entities/notification.entity';
import type { CreateOrderResponseDto } from '../src/modules/orders/dto/order-response.dto';
import { Order } from '../src/modules/orders/entities/order.entity';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity';
import { Product } from '../src/modules/products/entities/product.entity';
import type { ShoppingPlanDetailResponseDto } from '../src/modules/shopping-plans/dto/shopping-plan-response.dto';
import { ShoppingPlan } from '../src/modules/shopping-plans/entities/shopping-plan.entity';
import { User } from '../src/modules/users/entities/user.entity';
import {
  createAccessToken,
  createE2eTestApp,
  createTestCategory,
  createTestProduct,
  createTestUser,
  httpRequest,
  resetTestDatabase,
  type E2eTestContext,
} from './utils/e2e-test-app.helper';

jest.setTimeout(30_000);

interface CreatePatHelperInput {
  name: string;
  scopes: AgentScope[];
  expiresInDays?: 7 | 30 | 90;
  allowUsePoints?: boolean;
  maxOrdersPerDay?: number;
  maxOrderSubtotal?: number;
  shippingReceiverName?: string;
  shippingPhone?: string;
  shippingAddress?: string;
}

describe('Phase 4 E2E & Concurrency Tests (T-416, NFR-021)', () => {
  let ctx: E2eTestContext;

  beforeAll(async () => {
    ctx = await createE2eTestApp();
  });

  beforeEach(async () => {
    await resetTestDatabase(ctx.dataSource);
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function createPatViaApi(
    jwtToken: string,
    input: CreatePatHelperInput,
  ): Promise<CreateAgentTokenResponseDto> {
    const hasOrderScope = input.scopes.includes(AgentScope.ORDER);
    const payload: CreatePatHelperInput = {
      name: input.name,
      scopes: input.scopes,
      expiresInDays: input.expiresInDays ?? 30,
      ...(hasOrderScope
        ? {
            allowUsePoints: input.allowUsePoints ?? false,
            maxOrdersPerDay: input.maxOrdersPerDay ?? 3,
            maxOrderSubtotal: input.maxOrderSubtotal ?? 2_000_000,
            shippingReceiverName: input.shippingReceiverName ?? 'Nguyễn Văn Agent',
            shippingPhone: input.shippingPhone ?? '0912345678',
            shippingAddress: input.shippingAddress ?? '123 Đường Láng, Đống Đa, Hà Nội',
          }
        : {}),
    };

    const res = await httpRequest(ctx.httpServer)
      .post('/api/v1/agent-tokens')
      .set('Authorization', `Bearer ${jwtToken}`)
      .send(payload)
      .expect(201);

    return (res.body as ApiSuccessResponse<CreateAgentTokenResponseDto>).data;
  }

  async function createDraftPlanViaApi(
    authToken: string,
    title: string,
    items: Array<{ productId: string; quantity: number }>,
  ): Promise<ShoppingPlanDetailResponseDto> {
    const res = await httpRequest(ctx.httpServer)
      .post('/api/v1/shopping-plans')
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        title,
        spaceProfile: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: true,
          wateringIntervalDays: 5,
        },
        budgetVnd: 2_000_000,
        items,
      })
      .expect(201);

    return (res.body as ApiSuccessResponse<ShoppingPlanDetailResponseDto>).data;
  }

  describe('IT-05: Default-Deny, Scope, ADMIN block & Per-Token Rate Limit', () => {
    it('should deny PAT with ["read"] scope on routes missing @AgentScope or lacking required scope (403 AGENT_SCOPE_DENIED) and log to agent_audit_logs', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it05-scope@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const readPat = await createPatViaApi(jwt, {
        name: 'Read-Only PAT',
        scopes: [AgentScope.READ],
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Cảnh',
        slug: 'cay-canh-it05',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Trầu Bà',
        price: 150_000,
        stock: 5,
      });

      // Route with @AgentScope('read') succeeds
      await httpRequest(ctx.httpServer)
        .get('/api/v1/shopping-plans')
        .set('Authorization', `Bearer ${readPat.token}`)
        .expect(200);

      // Route missing @AgentScope -> default-deny 403 AGENT_SCOPE_DENIED
      const noScopeRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${readPat.token}`)
        .set('X-MCP-Tool', 'forbidden_create_token')
        .send({ name: 'Nested', scopes: [AgentScope.READ], expiresInDays: 7 })
        .expect(403);
      expect((noScopeRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.AGENT_SCOPE_DENIED);

      const reviewsNoScopeRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/reviews')
        .set('Authorization', `Bearer ${readPat.token}`)
        .send({
          orderItemId: '10000000-0000-4000-8000-000000000001',
          rating: 5,
          comment: 'Test',
        })
        .expect(403);
      expect((reviewsNoScopeRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_SCOPE_DENIED,
      );

      // Route requiring 'plan' scope -> 403 AGENT_SCOPE_DENIED
      const planScopeRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/shopping-plans')
        .set('Authorization', `Bearer ${readPat.token}`)
        .set('X-MCP-Tool', 'create_shopping_plan')
        .send({
          title: 'Plan Blocked',
          items: [{ productId: product.id, quantity: 1 }],
        })
        .expect(403);
      expect((planScopeRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_SCOPE_DENIED,
      );

      // Route requiring 'order' scope -> 403 AGENT_SCOPE_DENIED
      const orderScopeRes = await httpRequest(ctx.httpServer)
        .patch('/api/v1/orders/10000000-0000-4000-8000-000000000001/cancel')
        .set('Authorization', `Bearer ${readPat.token}`)
        .send({})
        .expect(403);
      expect((orderScopeRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_SCOPE_DENIED,
      );

      const auditRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/agent-tokens/audit-logs')
        .set('Authorization', `Bearer ${jwt}`)
        .query({ tokenId: readPat.id, limit: 20 })
        .expect(200);

      const auditLogs = (auditRes.body as ApiSuccessResponse<AgentAuditLogItemResponseDto[]>).data;

      expect(auditLogs.length).toBeGreaterThanOrEqual(4);
      expect(auditLogs.every((log) => log.statusCode === 403)).toBe(true);
      expect(auditLogs.every((log) => log.errorCode === ERROR_CODES.AGENT_SCOPE_DENIED)).toBe(true);
      expect(auditLogs.some((log) => log.mcpTool === 'create_shopping_plan')).toBe(true);
    });

    it('should forbid ADMIN user from creating or using PAT on POST /api/v1/agent-tokens (403 FORBIDDEN)', async () => {
      const admin = await createTestUser(ctx.dataSource, {
        email: 'it05-admin@plantshop.local',
        role: UserRole.ADMIN,
        isEmailVerified: true,
      });
      const adminJwt = await createAccessToken(ctx.app, admin);

      const createRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${adminJwt}`)
        .send({
          name: 'Admin PAT',
          scopes: [AgentScope.READ],
          expiresInDays: 7,
        })
        .expect(403);

      expect((createRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.FORBIDDEN);

      const listRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${adminJwt}`)
        .expect(403);

      expect((listRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('should enforce 60 req/min per-token rate limit (429 TOO_MANY_REQUESTS) and audit 403/429 without logging GET 200', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it05-ratelimit@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'Rate Limit PAT',
        scopes: [AgentScope.READ],
      });

      for (let i = 0; i < 60; i++) {
        await httpRequest(ctx.httpServer)
          .get('/api/v1/shopping-plans')
          .set('Authorization', `Bearer ${pat.token}`)
          .set('X-MCP-Tool', 'list_shopping_plans')
          .expect(200);
      }

      const rateLimitedRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/shopping-plans')
        .set('Authorization', `Bearer ${pat.token}`)
        .set('X-MCP-Tool', 'list_shopping_plans')
        .expect(429);

      expect((rateLimitedRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.TOO_MANY_REQUESTS,
      );

      const auditRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/agent-tokens/audit-logs')
        .set('Authorization', `Bearer ${jwt}`)
        .query({ tokenId: pat.id, limit: 50 })
        .expect(200);

      const auditLogs = (auditRes.body as ApiSuccessResponse<AgentAuditLogItemResponseDto[]>).data;

      expect(auditLogs).toHaveLength(1);
      expect(auditLogs[0].statusCode).toBe(429);
      expect(auditLogs[0].errorCode).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
      expect(auditLogs[0].mcpTool).toBe('list_shopping_plans');
    });
  });

  describe('IT-06: Concurrency for maxOrdersPerDay & shoppingPlanId conversion', () => {
    it('should convert DRAFT shoppingPlanId exactly once under Promise.all (1x 201 CONVERTED, 1x 409 SHOPPING_PLAN_NOT_DRAFT)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it06-plan-race@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'Plan Race PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        maxOrdersPerDay: 5,
        maxOrderSubtotal: 2_000_000,
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Để Bàn',
        slug: 'cay-de-ban-it06-1',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Lưỡi Hổ',
        price: 200_000,
        stock: 10,
      });

      const plan = await createDraftPlanViaApi(pat.token, 'Race Plan', [
        { productId: product.id, quantity: 2 },
      ]);

      const [res1, res2] = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${pat.token}`)
          .send({ shoppingPlanId: plan.id, paymentMethod: PaymentMethod.COD }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${pat.token}`)
          .send({ shoppingPlanId: plan.id, paymentMethod: PaymentMethod.COD }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);

      const winner = res1.status === 201 ? res1 : res2;
      const loser = res1.status === 409 ? res1 : res2;

      const createdOrder = (winner.body as ApiSuccessResponse<CreateOrderResponseDto>).data;
      expect((loser.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT);

      const updatedPlan = await ctx.dataSource
        .getRepository(ShoppingPlan)
        .findOneByOrFail({ id: plan.id });
      expect(updatedPlan.status).toBe(ShoppingPlanStatus.CONVERTED);
      expect(updatedPlan.convertedOrderId).toBe(createdOrder.id);

      const updatedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      expect(updatedProduct.stock).toBe(8);
    });

    it('should enforce maxOrdersPerDay = 1 under Promise.all across 2 DRAFT plans (1x 201, 1x 429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it06-daily-limit@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'Daily Limit 1 PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        maxOrdersPerDay: 1,
        maxOrderSubtotal: 2_000_000,
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Phong Thủy',
        slug: 'cay-phong-thuy-it06-2',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Kim Ngân',
        price: 300_000,
        stock: 10,
      });

      const plan1 = await createDraftPlanViaApi(pat.token, 'Daily Plan 1', [
        { productId: product.id, quantity: 1 },
      ]);
      const plan2 = await createDraftPlanViaApi(pat.token, 'Daily Plan 2', [
        { productId: product.id, quantity: 1 },
      ]);

      const [res1, res2] = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${pat.token}`)
          .send({ shoppingPlanId: plan1.id, paymentMethod: PaymentMethod.COD }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${pat.token}`)
          .send({ shoppingPlanId: plan2.id, paymentMethod: PaymentMethod.COD }),
      ]);

      const statuses = [res1.status, res2.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 429]);

      const loser = res1.status === 429 ? res1 : res2;
      expect((loser.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_DAILY_ORDER_LIMIT_EXCEEDED,
      );

      const ordersCount = await ctx.dataSource.getRepository(Order).count({
        where: { userId: customer.id },
      });
      expect(ordersCount).toBe(1);
    });

    it('should avoid deadlocks under concurrent agent order placement and order cancellation for the same user (lock order: agent_tokens -> users -> shopping_plans -> products ASC)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it06-deadlock@plantshop.local',
        isEmailVerified: true,
        greenPoints: 100,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'No Deadlock PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        allowUsePoints: true,
        maxOrdersPerDay: 5,
        maxOrderSubtotal: 2_000_000,
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Văn Phòng',
        slug: 'cay-van-phong-it06-3',
      });
      const productA = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Cau Tiểu Trâm',
        price: 250_000,
        stock: 10,
      });
      const productB = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Ngọc Ngân',
        price: 250_000,
        stock: 10,
      });

      const existingOrderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${jwt}`)
        .send({
          items: [
            { productId: productA.id, quantity: 2 },
            { productId: productB.id, quantity: 2 },
          ],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Đường Láng, Hà Nội',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 10,
        })
        .expect(201);

      const existingOrder = (existingOrderRes.body as ApiSuccessResponse<CreateOrderResponseDto>)
        .data;

      const draftPlan = await createDraftPlanViaApi(pat.token, 'Concurrent Plan', [
        { productId: productB.id, quantity: 3 },
        { productId: productA.id, quantity: 3 },
      ]);

      const [cancelRes, placeRes] = await Promise.all([
        httpRequest(ctx.httpServer)
          .patch(`/api/v1/orders/${existingOrder.id}/cancel`)
          .set('Authorization', `Bearer ${jwt}`)
          .send({ cancelReason: 'Đổi ý' }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${pat.token}`)
          .send({
            shoppingPlanId: draftPlan.id,
            paymentMethod: PaymentMethod.COD,
            usedPoints: 5,
          }),
      ]);

      expect(cancelRes.status).toBe(200);
      expect(placeRes.status).toBe(201);

      const [reloadedA, reloadedB, reloadedUser] = await Promise.all([
        ctx.dataSource.getRepository(Product).findOneByOrFail({ id: productA.id }),
        ctx.dataSource.getRepository(Product).findOneByOrFail({ id: productB.id }),
        ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id }),
      ]);

      expect(reloadedA.stock).toBe(7);
      expect(reloadedB.stock).toBe(7);
      expect(reloadedUser.greenPoints).toBe(95);
    });
  });

  describe('IT-07: Agent Order Guards, Token-Isolated Cancel & AGENT_ORDER_PLACED', () => {
    it('should reject VNPAY (403 AGENT_PAYMENT_METHOD_NOT_ALLOWED), subtotal overflow (403 AGENT_ORDER_AMOUNT_EXCEEDED), and usedPoints > 0 when disallowed (403 AGENT_POINTS_NOT_ALLOWED)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it07-guards@plantshop.local',
        isEmailVerified: true,
        greenPoints: 50,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'Guarded PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        allowUsePoints: false,
        maxOrdersPerDay: 5,
        maxOrderSubtotal: 400_000,
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Cảnh Lớn',
        slug: 'cay-canh-lon-it07',
      });
      const smallPlant = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Sen Đá',
        price: 150_000,
        stock: 10,
      });
      const expensivePlant = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Bàng Singapore',
        price: 550_000,
        stock: 10,
      });

      const smallPlan = await createDraftPlanViaApi(pat.token, 'Small Plan', [
        { productId: smallPlant.id, quantity: 1 },
      ]);
      const expensivePlan = await createDraftPlanViaApi(pat.token, 'Expensive Plan', [
        { productId: expensivePlant.id, quantity: 1 },
      ]);

      // 1. VNPAY disallowed for Agent PAT
      const vnpayRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${pat.token}`)
        .send({ shoppingPlanId: smallPlan.id, paymentMethod: PaymentMethod.VNPAY })
        .expect(403);
      expect((vnpayRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_PAYMENT_METHOD_NOT_ALLOWED,
      );

      // 2. Subtotal exceeds maxOrderSubtotal
      const amountRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${pat.token}`)
        .send({ shoppingPlanId: expensivePlan.id, paymentMethod: PaymentMethod.COD })
        .expect(403);
      expect((amountRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_ORDER_AMOUNT_EXCEEDED,
      );

      // 3. usedPoints > 0 when allowUsePoints = false
      const pointsRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${pat.token}`)
        .send({
          shoppingPlanId: smallPlan.id,
          paymentMethod: PaymentMethod.COD,
          usedPoints: 5,
        })
        .expect(403);
      expect((pointsRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_POINTS_NOT_ALLOWED,
      );
    });

    it('should emit AGENT_ORDER_PLACED notification after agent COD order commit', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it07-notify@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const pat = await createPatViaApi(jwt, {
        name: 'Notify PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Ban Công',
        slug: 'cay-ban-cong-it07',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Hoa Giấy',
        price: 250_000,
        stock: 5,
      });

      const plan = await createDraftPlanViaApi(pat.token, 'Notify Plan', [
        { productId: product.id, quantity: 1 },
      ]);

      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${pat.token}`)
        .set('X-MCP-Tool', 'place_cod_order_from_plan')
        .send({ shoppingPlanId: plan.id, paymentMethod: PaymentMethod.COD })
        .expect(201);

      const createdOrder = (orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>).data;

      // Wait briefly for async EventEmitter2 listener to commit notification
      let notifications: Notification[] = [];
      for (let attempt = 0; attempt < 10; attempt++) {
        notifications = await ctx.dataSource.getRepository(Notification).find({
          where: { userId: customer.id, type: NotificationType.AGENT_ORDER_PLACED },
        });
        if (notifications.length > 0) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }

      expect(notifications).toHaveLength(1);
      expect(notifications[0].metadata.orderId).toBe(createdOrder.id);
      expect(notifications[0].metadata.tokenId).toBe(pat.id);
    });

    it('should isolate cancel by token: PAT B same user -> 403 AGENT_ORDER_CANCEL_FORBIDDEN, PAT C other user -> 404 NOT_FOUND, PAT A -> 200 restoring stock and points', async () => {
      const customer1 = await createTestUser(ctx.dataSource, {
        email: 'it07-owner@plantshop.local',
        isEmailVerified: true,
        greenPoints: 30,
      });
      const customer2 = await createTestUser(ctx.dataSource, {
        email: 'it07-other@plantshop.local',
        isEmailVerified: true,
      });

      const jwt1 = await createAccessToken(ctx.app, customer1);
      const jwt2 = await createAccessToken(ctx.app, customer2);

      const patA = await createPatViaApi(jwt1, {
        name: 'PAT A',
        scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
        allowUsePoints: true,
      });
      const patB = await createPatViaApi(jwt1, {
        name: 'PAT B',
        scopes: [AgentScope.READ, AgentScope.ORDER],
      });
      const patC = await createPatViaApi(jwt2, {
        name: 'PAT C',
        scopes: [AgentScope.READ, AgentScope.ORDER],
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that-it07',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Monstera',
        price: 300_000,
        stock: 5,
      });

      const plan = await createDraftPlanViaApi(patA.token, 'Cancel Isolation Plan', [
        { productId: product.id, quantity: 2 },
      ]);

      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${patA.token}`)
        .send({
          shoppingPlanId: plan.id,
          paymentMethod: PaymentMethod.COD,
          usedPoints: 10,
        })
        .expect(201);

      const orderId = (orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>).data.id;

      // PAT B (same user, different token) -> 403 AGENT_ORDER_CANCEL_FORBIDDEN
      const patBRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${patB.token}`)
        .send({ cancelReason: 'Wrong token' })
        .expect(403);
      expect((patBRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_ORDER_CANCEL_FORBIDDEN,
      );

      // PAT C (other user) -> 404 NOT_FOUND
      const patCRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${patC.token}`)
        .send({ cancelReason: 'Other user' })
        .expect(404);
      expect((patCRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.NOT_FOUND);

      // PAT A (creator token) -> 200 OK, restores stock & points
      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${patA.token}`)
        .set('X-MCP-Tool', 'cancel_agent_order')
        .send({ cancelReason: 'Customer requested cancel' })
        .expect(200);

      const reloadedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      const reloadedUser = await ctx.dataSource
        .getRepository(User)
        .findOneByOrFail({ id: customer1.id });
      const reloadedOrder = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: orderId });

      expect(reloadedProduct.stock).toBe(5);
      expect(reloadedUser.greenPoints).toBe(30);
      expect(reloadedOrder.orderStatus).toBe(OrderStatus.CANCELLED);
    });
  });

  describe('test-plan.md §4.3: PAT Lifecycle, Web Handoff, Care Plans & Discovery', () => {
    it('should enforce max 5 active PATs (409 AGENT_TOKEN_LIMIT_REACHED), allow recreate after revoke, require verified email for order scope (403 EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER), reject revoked/expired PAT (401 INVALID_AGENT_TOKEN), and never expose raw token on GET /agent-tokens', async () => {
      const unverified = await createTestUser(ctx.dataSource, {
        email: 'unverified@plantshop.local',
        isEmailVerified: false,
      });
      const unverifiedJwt = await createAccessToken(ctx.app, unverified);

      const unverifiedOrderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${unverifiedJwt}`)
        .send({
          name: 'Unverified Order PAT',
          scopes: [AgentScope.READ, AgentScope.ORDER],
          expiresInDays: 7,
          shippingReceiverName: 'Nguyễn Văn A',
          shippingPhone: '0912345678',
          shippingAddress: '123 Đường Láng, Đống Đa, Hà Nội',
        })
        .expect(403);
      expect((unverifiedOrderRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER,
      );

      const customer = await createTestUser(ctx.dataSource, {
        email: 'lifecycle@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);

      const createdTokens: CreateAgentTokenResponseDto[] = [];
      for (let i = 1; i <= 5; i++) {
        createdTokens.push(
          await createPatViaApi(jwt, {
            name: `PAT #${i}`,
            scopes: [AgentScope.READ],
          }),
        );
      }

      // 6th active PAT -> 409 AGENT_TOKEN_LIMIT_REACHED
      const sixthRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${jwt}`)
        .send({ name: 'PAT #6', scopes: [AgentScope.READ], expiresInDays: 7 })
        .expect(409);
      expect((sixthRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.AGENT_TOKEN_LIMIT_REACHED,
      );

      // Revoke 1st PAT -> 200, then recreate succeeds
      await httpRequest(ctx.httpServer)
        .delete(`/api/v1/agent-tokens/${createdTokens[0].id}`)
        .set('Authorization', `Bearer ${jwt}`)
        .expect(200);

      const recreated = await createPatViaApi(jwt, {
        name: 'PAT #6 Recreated',
        scopes: [AgentScope.READ],
      });

      // Revoked PAT fails with 401 INVALID_AGENT_TOKEN
      const revokedUseRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/shopping-plans')
        .set('Authorization', `Bearer ${createdTokens[0].token}`)
        .expect(401);
      expect((revokedUseRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // Expire 2nd PAT directly in DB and verify 401 INVALID_AGENT_TOKEN
      await ctx.dataSource
        .getRepository(AgentToken)
        .update({ id: createdTokens[1].id }, { expiresAt: new Date(Date.now() - 60_000) });

      const expiredCount = await ctx.dataSource
        .getRepository(AgentToken)
        .count({ where: { id: createdTokens[1].id, expiresAt: LessThan(new Date()) } });
      expect(expiredCount).toBe(1);

      const expiredUseRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/shopping-plans')
        .set('Authorization', `Bearer ${createdTokens[1].token}`)
        .expect(401);
      expect((expiredUseRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.INVALID_AGENT_TOKEN,
      );

      // GET /agent-tokens must never return raw token or tokenHash
      const listRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/agent-tokens')
        .set('Authorization', `Bearer ${jwt}`)
        .expect(200);
      const list = (listRes.body as ApiSuccessResponse<AgentTokenListItemResponseDto[]>).data;
      expect(list.some((item) => item.id === recreated.id)).toBe(true);
      for (const item of list) {
        const record = item as unknown as Record<string, unknown>;
        expect(record.token).toBeUndefined();
        expect(record.tokenHash).toBeUndefined();
        expect(item.tokenPrefix).toMatch(/^ps_pat_/);
      }
    });

    it('should support Web Handoff via shoppingPlanId where JWT user modifies cart items and POST /orders converts plan to CONVERTED with convertedOrderId', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'handoff@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);
      const planPat = await createPatViaApi(jwt, {
        name: 'Handoff Plan PAT',
        scopes: [AgentScope.READ, AgentScope.PLAN],
      });

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây & Chậu',
        slug: 'cay-va-chau-handoff',
      });
      const plantA = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Trầu Bà',
        price: 150_000,
        stock: 5,
      });
      const potB = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Chậu Gốm Trắng',
        productType: ProductType.POT,
        lightRequirement: null,
        wateringIntervalDays: null,
        careLevel: null,
        isPetFriendly: null,
        price: 120_000,
        stock: 5,
      });

      const plan = await createDraftPlanViaApi(planPat.token, 'Web Handoff Plan', [
        { productId: plantA.id, quantity: 1 },
      ]);

      // User edits cart on Web (replaces plantA with potB x2) and submits with shoppingPlanId
      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${jwt}`)
        .send({
          items: [{ productId: potB.id, quantity: 2 }],
          receiverName: 'Nguyễn Thị Web',
          phone: '0912345678',
          address: '45 Lê Lợi, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          shoppingPlanId: plan.id,
        })
        .expect(201);

      const createdOrder = (orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>).data;
      expect(createdOrder.items).toHaveLength(1);
      expect(createdOrder.items[0].productId).toBe(potB.id);
      expect(createdOrder.items[0].quantity).toBe(2);

      const convertedPlan = await ctx.dataSource
        .getRepository(ShoppingPlan)
        .findOneByOrFail({ id: plan.id });
      expect(convertedPlan.status).toBe(ShoppingPlanStatus.CONVERTED);
      expect(convertedPlan.convertedOrderId).toBe(createdOrder.id);
    });

    it('should enforce Care Plan source rules: non-DELIVERED orderItem -> 409 ORDER_NOT_DELIVERED, non-PLANT -> 400 CARE_PLAN_PLANT_ONLY, inactive PLANT -> 201, FERTILIZE keeps lastWateredAt, WATER updates lastWateredAt and sets isDue = false', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'care-rules@plantshop.local',
        isEmailVerified: true,
      });
      const jwt = await createAccessToken(ctx.app, customer);

      const category = await createTestCategory(ctx.dataSource, {
        name: 'Chăm Sóc Cây',
        slug: 'cham-soc-cay-p4',
      });
      const inactivePlant = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Dương Xỉ (Ẩn)',
        productType: ProductType.PLANT,
        wateringIntervalDays: 3,
        isActive: false,
        price: 180_000,
        stock: 5,
      });
      const pot = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Chậu Đất Nung',
        productType: ProductType.POT,
        lightRequirement: null,
        wateringIntervalDays: null,
        careLevel: null,
        isPetFriendly: null,
        price: 90_000,
        stock: 5,
      });

      // Pending order -> orderItem not DELIVERED
      const pendingOrderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${jwt}`)
        .send({
          items: [{ productId: pot.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn Care',
          phone: '0912345678',
          address: '10 Hoàng Diệu, Hà Nội',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(201);
      const pendingOrderId = (pendingOrderRes.body as ApiSuccessResponse<CreateOrderResponseDto>)
        .data.id;
      const pendingOrderItem = await ctx.dataSource
        .getRepository(OrderItem)
        .findOneByOrFail({ orderId: pendingOrderId });

      const notDeliveredRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/care-plans')
        .set('Authorization', `Bearer ${jwt}`)
        .send({ orderItemId: pendingOrderItem.id })
        .expect(409);
      expect((notDeliveredRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.ORDER_NOT_DELIVERED,
      );

      // Non-PLANT productId -> 400 CARE_PLAN_PLANT_ONLY
      const nonPlantRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/care-plans')
        .set('Authorization', `Bearer ${jwt}`)
        .send({ productId: pot.id })
        .expect(400);
      expect((nonPlantRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.CARE_PLAN_PLANT_ONLY,
      );

      // Inactive PLANT with lastWateredAt = null -> 201 Created and isDue = true
      const createCareRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/care-plans')
        .set('Authorization', `Bearer ${jwt}`)
        .send({
          productId: inactivePlant.id,
          nickname: 'Dương Xỉ Ban Công',
          wateringIntervalDays: 4,
          lastWateredAt: null,
        })
        .expect(201);

      const carePlan = (createCareRes.body as ApiSuccessResponse<CarePlanResponseDto>).data;
      expect(carePlan.lastWateredAt).toBeNull();
      expect(carePlan.isDue).toBe(true);

      // FERTILIZE keeps lastWateredAt = null
      const fertilizeRes = await httpRequest(ctx.httpServer)
        .post(`/api/v1/care-plans/${carePlan.id}/logs`)
        .set('Authorization', `Bearer ${jwt}`)
        .send({ actionType: CareActionType.FERTILIZE, note: 'Bón phân NPK' })
        .expect(201);
      const afterFertilize = (fertilizeRes.body as ApiSuccessResponse<CreateCareLogResponseDto>)
        .data;
      expect(afterFertilize.carePlan.lastWateredAt).toBeNull();
      expect(afterFertilize.carePlan.isDue).toBe(true);

      // WATER updates lastWateredAt and sets isDue = false
      const waterRes = await httpRequest(ctx.httpServer)
        .post(`/api/v1/care-plans/${carePlan.id}/logs`)
        .set('Authorization', `Bearer ${jwt}`)
        .send({ actionType: CareActionType.WATER, note: 'Tưới đẫm' })
        .expect(201);
      const afterWater = (waterRes.body as ApiSuccessResponse<CreateCareLogResponseDto>).data;
      expect(afterWater.carePlan.lastWateredAt).not.toBeNull();
      expect(afterWater.carePlan.isDue).toBe(false);
    });

    it('should serve GET /llms.txt with HTTP 200, Content-Type text/plain, and no JSON envelope', async () => {
      const res = await httpRequest(ctx.httpServer).get('/llms.txt').expect(200);

      expect(res.headers['content-type']).toMatch(/^text\/plain\b/);
      expect(res.text).toContain('PlantShop');
      expect(() => {
        JSON.parse(res.text);
      }).toThrow();
    });
  });
});
