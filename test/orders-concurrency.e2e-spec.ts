import { ERROR_CODES } from '../src/common/constants/error-codes';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from '../src/common/enums/database.enums';
import type { ApiErrorResponse } from '../src/common/filters/all-exceptions.filter';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import type { OrderDetailResponseDto } from '../src/modules/orders/dto/order-response.dto';
import { Order } from '../src/modules/orders/entities/order.entity';
import { Product } from '../src/modules/products/entities/product.entity';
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

describe('Orders Concurrency & Isolation (e2e - P1, T-118)', () => {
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

  describe('IT-01 — 2 đơn đặt tranh chấp tồn kho cuối cùng (NFR-014, NFR-008)', () => {
    it('nên cho đúng 1 request 201 Created và 1 request 409 INSUFFICIENT_STOCK (kèm details.productId), DB còn stock = 0 khi chạy Promise.all 2 đơn đặt 1 món có stock = 1', async () => {
      const customer1 = await createTestUser(ctx.dataSource, {
        email: 'it01-c1@plantshop.local',
      });
      const customer2 = await createTestUser(ctx.dataSource, {
        email: 'it01-c2@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Bàng Singapore Hiếm',
        price: 150_000,
        stock: 1,
      });

      const [token1, token2] = await Promise.all([
        createAccessToken(ctx.app, customer1),
        createAccessToken(ctx.app, customer2),
      ]);

      const payload = {
        items: [{ productId: product.id, quantity: 1 }],
        receiverName: 'Nguyễn Văn A',
        phone: '0912345678',
        address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
        paymentMethod: PaymentMethod.COD,
      };

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token1}`)
          .send(payload),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token2}`)
          .send(payload),
      ]);

      const created = responses.filter((r) => r.status === 201);
      const conflicted = responses.filter((r) => r.status === 409);

      expect(created).toHaveLength(1);
      expect(conflicted).toHaveLength(1);

      const conflictBody = conflicted[0].body as ApiErrorResponse;
      expect(conflictBody.errorCode).toBe(ERROR_CODES.INSUFFICIENT_STOCK);
      expect(conflictBody.details).toEqual({ productId: product.id });

      const updatedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneOrFail({ where: { id: product.id } });
      const totalOrders = await ctx.dataSource.getRepository(Order).count();

      expect(updatedProduct.stock).toBe(0);
      expect(totalOrders).toBe(1);
    });
  });

  describe('IT-02 — Item thứ 2 thiếu hàng phải rollback toàn bộ đơn (NFR-014, NFR-008)', () => {
    it('nên trả 409 INSUFFICIENT_STOCK (details.productId = B) và giữ nguyên tồn kho cả A (= 5) và B (= 1) khi đặt [A: 2, B: 2] với stock A=5, B=1', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it02-c1@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Để Bàn',
        slug: 'cay-de-ban',
      });

      const p1 = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây A',
        price: 100_000,
        stock: 10,
      });
      const p2 = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây B',
        price: 120_000,
        stock: 10,
      });

      const [first, second] = [p1, p2].sort((a, b) => a.id.localeCompare(b.id));

      const productRepo = ctx.dataSource.getRepository(Product);
      await productRepo.update({ id: first.id }, { stock: 5 });
      await productRepo.update({ id: second.id }, { stock: 1 });

      const token = await createAccessToken(ctx.app, customer);

      const response = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .send({
          items: [
            { productId: first.id, quantity: 2 },
            { productId: second.id, quantity: 2 },
          ],
          receiverName: 'Nguyễn Văn B',
          phone: '0912345678',
          address: '456 Lê Lợi, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(409);

      const body = response.body as ApiErrorResponse;
      expect(body.errorCode).toBe(ERROR_CODES.INSUFFICIENT_STOCK);
      expect(body.details).toEqual({ productId: second.id });

      const afterFirst = await productRepo.findOneOrFail({ where: { id: first.id } });
      const afterSecond = await productRepo.findOneOrFail({ where: { id: second.id } });
      const totalOrders = await ctx.dataSource.getRepository(Order).count();

      expect(afterFirst.stock).toBe(5);
      expect(afterSecond.stock).toBe(1);
      expect(totalOrders).toBe(0);
    });
  });

  describe('IT-03 — Admin chuyển DELIVERED 2 lần song song (NFR-014, BR-022)', () => {
    it('nên chỉ cho 1 request 200 OK (DELIVERED/PAID, isPointsAwarded = true) và request còn lại 409 INVALID_ORDER_TRANSITION khi chạy Promise.all 2 request PATCH /api/v1/admin/orders/:id/status { status: DELIVERED } trên đơn COD đang SHIPPING', async () => {
      const admin = await createTestUser(ctx.dataSource, {
        email: 'it03-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const initialGreenPoints = 10;
      const customer = await createTestUser(ctx.dataSource, {
        email: 'it03-c1@plantshop.local',
        greenPoints: initialGreenPoints,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Ban Công',
        slug: 'cay-ban-cong',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Hoa Giấy',
        price: 250_000,
        stock: 10,
      });

      const [adminToken, customerToken] = await Promise.all([
        createAccessToken(ctx.app, admin),
        createAccessToken(ctx.app, customer),
      ]);

      const createRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Minh Anh',
          phone: '0912345678',
          address: '789 Hai Bà Trưng, Quận 3, TP.HCM',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(201);

      const orderId = (createRes.body as ApiSuccessResponse<OrderDetailResponseDto>).data.id;

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: OrderStatus.CONFIRMED })
        .expect(200);

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${orderId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: OrderStatus.SHIPPING })
        .expect(200);

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .patch(`/api/v1/admin/orders/${orderId}/status`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status: OrderStatus.DELIVERED }),
        httpRequest(ctx.httpServer)
          .patch(`/api/v1/admin/orders/${orderId}/status`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status: OrderStatus.DELIVERED }),
      ]);

      const succeeded = responses.filter((r) => r.status === 200);
      const conflicted = responses.filter((r) => r.status === 409);

      expect(succeeded).toHaveLength(1);
      expect(conflicted).toHaveLength(1);

      const okBody = succeeded[0].body as ApiSuccessResponse<OrderDetailResponseDto>;
      expect(okBody.data.orderStatus).toBe(OrderStatus.DELIVERED);
      expect(okBody.data.paymentStatus).toBe(PaymentStatus.PAID);

      const conflictBody = conflicted[0].body as ApiErrorResponse;
      expect(conflictBody.errorCode).toBe(ERROR_CODES.INVALID_ORDER_TRANSITION);

      const orderInDb = await ctx.dataSource
        .getRepository(Order)
        .findOneOrFail({ where: { id: orderId } });
      expect(orderInDb.orderStatus).toBe(OrderStatus.DELIVERED);
      expect(orderInDb.paymentStatus).toBe(PaymentStatus.PAID);
      expect(orderInDb.isPointsAwarded).toBe(true);
      expect(orderInDb.earnedPoints).toBeGreaterThan(0);

      const customerInDb = await ctx.dataSource
        .getRepository(User)
        .findOneOrFail({ where: { id: customer.id } });
      expect(customerInDb.greenPoints).toBe(initialGreenPoints + orderInDb.earnedPoints);
    });
  });

  describe('Orders Concurrency & Resource Isolation (P1 — FR-017, FR-018, NFR-008)', () => {
    it('nên không xảy ra PostgreSQL deadlock (40P01) khi chạy Promise.all 2 đơn chứa cùng cặp sản phẩm theo thứ tự ngược nhau [A, B] và [B, A]', async () => {
      const customer1 = await createTestUser(ctx.dataSource, {
        email: 'deadlock-c1@plantshop.local',
      });
      const customer2 = await createTestUser(ctx.dataSource, {
        email: 'deadlock-c2@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Phong Thủy',
        slug: 'cay-phong-thuy',
      });
      const productA = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Kim Ngân',
        price: 200_000,
        stock: 10,
      });
      const productB = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Kim Tiền',
        price: 220_000,
        stock: 10,
      });

      const [token1, token2] = await Promise.all([
        createAccessToken(ctx.app, customer1),
        createAccessToken(ctx.app, customer2),
      ]);

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token1}`)
          .send({
            items: [
              { productId: productA.id, quantity: 2 },
              { productId: productB.id, quantity: 3 },
            ],
            receiverName: 'Khách 1',
            phone: '0912345678',
            address: '10 Đường Số 1, Quận 7, TP.HCM',
            paymentMethod: PaymentMethod.COD,
          }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token2}`)
          .send({
            items: [
              { productId: productB.id, quantity: 4 },
              { productId: productA.id, quantity: 1 },
            ],
            receiverName: 'Khách 2',
            phone: '0987654321',
            address: '20 Đường Số 2, Quận 7, TP.HCM',
            paymentMethod: PaymentMethod.COD,
          }),
      ]);

      expect(responses[0].status).toBe(201);
      expect(responses[1].status).toBe(201);

      const productRepo = ctx.dataSource.getRepository(Product);
      const afterA = await productRepo.findOneOrFail({ where: { id: productA.id } });
      const afterB = await productRepo.findOneOrFail({ where: { id: productB.id } });

      expect(afterA.stock).toBe(7);
      expect(afterB.stock).toBe(3);
    });

    it('nên trả 404 NOT_FOUND khi Customer B truy cập GET /api/v1/orders/:id hoặc PATCH /api/v1/orders/:id/cancel đơn của Customer A', async () => {
      const customerA = await createTestUser(ctx.dataSource, {
        email: 'isolation-a@plantshop.local',
      });
      const customerB = await createTestUser(ctx.dataSource, {
        email: 'isolation-b@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Mini',
        slug: 'cay-mini',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Sen Đá',
        price: 75_000,
        stock: 5,
      });

      const [tokenA, tokenB] = await Promise.all([
        createAccessToken(ctx.app, customerA),
        createAccessToken(ctx.app, customerB),
      ]);

      const createRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Khách A',
          phone: '0912345678',
          address: '100 Điện Biên Phủ, Bình Thạnh, TP.HCM',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(201);

      const orderId = (createRes.body as ApiSuccessResponse<OrderDetailResponseDto>).data.id;

      const getRes = await httpRequest(ctx.httpServer)
        .get(`/api/v1/orders/${orderId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
      expect((getRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.NOT_FOUND);

      const cancelRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${orderId}/cancel`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ cancelReason: 'Thử hủy đơn người khác' })
        .expect(404);
      expect((cancelRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.NOT_FOUND);

      const orderInDb = await ctx.dataSource
        .getRepository(Order)
        .findOneOrFail({ where: { id: orderId } });
      expect(orderInDb.orderStatus).toBe(OrderStatus.PENDING);
    });
  });
});
