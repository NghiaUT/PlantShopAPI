import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '../src/common/constants/error-codes';
import {
  NotificationType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
  UserRole,
} from '../src/common/enums/database.enums';
import type { ApiErrorResponse } from '../src/common/filters/all-exceptions.filter';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import { hmacSha512Hex } from '../src/common/utils/crypto.util';
import type {
  CreateOrderResponseDto,
  OrderDetailResponseDto,
} from '../src/modules/orders/dto/order-response.dto';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity';
import { Order } from '../src/modules/orders/entities/order.entity';
import type { NotificationResponseDto } from '../src/modules/notifications/dto/notification-response.dto';
import type {
  VnpayIpnResponseDto,
  VnpayReturnResponseDto,
} from '../src/modules/payments/dto/vnpay-response.dto';
import { VNPAY_IPN_RESPONSES } from '../src/modules/payments/payments.constants';
import { Product } from '../src/modules/products/entities/product.entity';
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

interface OpenApiDocumentLike {
  openapi: string;
  components?: {
    securitySchemes?: Record<string, unknown>;
  };
  paths: Record<string, unknown>;
}

function signVnpayQuery(
  params: Record<string, string>,
  hashSecret: string,
): Record<string, string> {
  const sortedParams = new URLSearchParams();
  const sortedKeys = Object.keys(params)
    .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
    .sort();

  for (const key of sortedKeys) {
    sortedParams.append(key, params[key]);
  }

  return {
    ...params,
    vnp_SecureHash: hmacSha512Hex(hashSecret, sortedParams.toString()),
  };
}

async function waitMs(ms: number): Promise<void> {
  await new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

describe('Phase 2 Integration & M2 Acceptance (e2e - P2, T-209)', () => {
  let ctx: E2eTestContext;
  let vnpHashSecret: string;
  let vnpTmnCode: string;

  beforeAll(async () => {
    ctx = await createE2eTestApp();
    const configService = ctx.app.get(ConfigService);
    vnpHashSecret = configService.getOrThrow<string>('VNP_HASH_SECRET');
    vnpTmnCode = configService.getOrThrow<string>('VNP_TMN_CODE');
  });

  beforeEach(async () => {
    await resetTestDatabase(ctx.dataSource);
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function createVnpayOrderFixture(): Promise<{
    customerId: string;
    customerToken: string;
    productId: string;
    orderId: string;
    vnpTxnRef: string;
    totalAmount: number;
  }> {
    const customer = await createTestUser(ctx.dataSource, {
      email: `vnpay-customer-${Date.now()}@plantshop.local`,
    });
    const category = await createTestCategory(ctx.dataSource, {
      name: 'Cây Để Bàn',
      slug: `cay-de-ban-${Date.now()}`,
    });
    const product = await createTestProduct(ctx.dataSource, category.id, {
      name: 'Cây Kim Ngân',
      price: 200_000,
      stock: 10,
    });
    const customerToken = await createAccessToken(ctx.app, customer);

    const createOrderRes = await httpRequest(ctx.httpServer)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        items: [{ productId: product.id, quantity: 1 }],
        receiverName: 'Nguyễn Văn A',
        phone: '0912345678',
        address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
        paymentMethod: PaymentMethod.VNPAY,
      })
      .expect(201);

    const orderBody = createOrderRes.body as ApiSuccessResponse<CreateOrderResponseDto>;
    expect(orderBody.data.paymentUrl).toBeDefined();

    const savedOrder = await ctx.dataSource
      .getRepository(Order)
      .findOneByOrFail({ id: orderBody.data.id });

    if (!savedOrder.vnpTxnRef) {
      throw new Error('VNPAY order missing vnpTxnRef');
    }

    return {
      customerId: customer.id,
      customerToken,
      productId: product.id,
      orderId: savedOrder.id,
      vnpTxnRef: savedOrder.vnpTxnRef,
      totalAmount: orderBody.data.totalAmount,
    };
  }

  describe('IT-04 — VNPay IPN gọi lặp (idempotent) trên PostgreSQL thật (NFR-014, FR-021, BR-023)', () => {
    it('nên trả RspCode "00" ở lần gọi hợp lệ đầu tiên và RspCode "02" ở các lần gọi lặp tuần tự, giữ đơn PENDING/PAID và không tác động kho lặp', async () => {
      const fixture = await createVnpayOrderFixture();

      const signedIpnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '14000001',
          vnp_PayDate: '20261219110000',
          vnp_OrderInfo: `Thanh toan don hang ${fixture.orderId}`,
        },
        vnpHashSecret,
      );

      const firstRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(signedIpnQuery)
        .expect(200);

      expect(firstRes.body).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const orderAfterFirst = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: fixture.orderId });
      const productAfterFirst = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: fixture.productId });

      expect(orderAfterFirst.orderStatus).toBe(OrderStatus.PENDING);
      expect(orderAfterFirst.paymentStatus).toBe(PaymentStatus.PAID);
      expect(orderAfterFirst.vnpTransactionNo).toBe('14000001');
      expect(orderAfterFirst.vnpPayDate).toBe('20261219110000');
      expect(productAfterFirst.stock).toBe(9);

      const secondRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(signedIpnQuery)
        .expect(200);
      const thirdRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(signedIpnQuery)
        .expect(200);

      expect(secondRes.body).toEqual(VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED);
      expect(thirdRes.body).toEqual(VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED);

      const orderAfterRepeats = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: fixture.orderId });
      const productAfterRepeats = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: fixture.productId });

      expect(orderAfterRepeats.orderStatus).toBe(OrderStatus.PENDING);
      expect(orderAfterRepeats.paymentStatus).toBe(PaymentStatus.PAID);
      expect(productAfterRepeats.stock).toBe(9);
    });

    it('nên chỉ cho 1 lần trả RspCode "00" và các lần còn lại trả RspCode "02" khi gọi GET /api/v1/payments/vnpay-ipn song song bằng Promise.all', async () => {
      const fixture = await createVnpayOrderFixture();

      const signedIpnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '14000002',
          vnp_PayDate: '20261219110100',
          vnp_OrderInfo: `Thanh toan don hang ${fixture.orderId}`,
        },
        vnpHashSecret,
      );

      const responses = await Promise.all([
        httpRequest(ctx.httpServer).get('/api/v1/payments/vnpay-ipn').query(signedIpnQuery),
        httpRequest(ctx.httpServer).get('/api/v1/payments/vnpay-ipn').query(signedIpnQuery),
        httpRequest(ctx.httpServer).get('/api/v1/payments/vnpay-ipn').query(signedIpnQuery),
        httpRequest(ctx.httpServer).get('/api/v1/payments/vnpay-ipn').query(signedIpnQuery),
      ]);

      for (const res of responses) {
        expect(res.status).toBe(200);
      }

      const bodies = responses.map((r) => r.body as VnpayIpnResponseDto);
      const confirmed = bodies.filter((b) => b.RspCode === '00');
      const alreadyConfirmed = bodies.filter((b) => b.RspCode === '02');

      expect(confirmed).toHaveLength(1);
      expect(alreadyConfirmed).toHaveLength(3);

      const finalOrder = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: fixture.orderId });
      const finalProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: fixture.productId });

      expect(finalOrder.orderStatus).toBe(OrderStatus.PENDING);
      expect(finalOrder.paymentStatus).toBe(PaymentStatus.PAID);
      expect(finalProduct.stock).toBe(9);
    });
  });

  describe('VNPay Concurrency, RspCode Precedence, Late IPN & vnpay-return (FR-021, FR-022, BR-018, BR-023, BR-024)', () => {
    it('nên cho tối đa 2 đơn VNPAY PENDING/UNPAID thành công và đơn thứ 3 trả 409 TOO_MANY_PENDING_PAYMENTS khi chạy Promise.all 3 request POST /api/v1/orders', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'vnpay-max2@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Phong Thủy',
        slug: 'cay-phong-thuy',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Phát Tài',
        price: 100_000,
        stock: 10,
      });
      const token = await createAccessToken(ctx.app, customer);

      const payload = {
        items: [{ productId: product.id, quantity: 1 }],
        receiverName: 'Trần Văn B',
        phone: '0987654321',
        address: '456 Lê Lợi, Quận 1, TP.HCM',
        paymentMethod: PaymentMethod.VNPAY,
      };

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token}`)
          .send(payload),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token}`)
          .send(payload),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token}`)
          .send(payload),
      ]);

      const created = responses.filter((r) => r.status === 201);
      const conflicted = responses.filter((r) => r.status === 409);

      expect(created).toHaveLength(2);
      expect(conflicted).toHaveLength(1);

      for (const res of created) {
        const body = res.body as ApiSuccessResponse<CreateOrderResponseDto>;
        expect(typeof body.data.paymentUrl).toBe('string');
      }

      const conflictBody = conflicted[0].body as ApiErrorResponse;
      expect(conflictBody.errorCode).toBe(ERROR_CODES.TOO_MANY_PENDING_PAYMENTS);

      const updatedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      const totalOrders = await ctx.dataSource.getRepository(Order).count();

      expect(updatedProduct.stock).toBe(8);
      expect(totalOrders).toBe(2);
    });

    it('nên trả HTTP 200 JSON thô (không bọc statusCode/data) đúng thứ tự ưu tiên RspCode: 97 -> 01 -> 04 -> 00 -> 02', async () => {
      const fixture = await createVnpayOrderFixture();

      // 1. Sai chữ ký -> RspCode '97' (ngay cả khi vnp_TxnRef không tồn tại)
      const badSigRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query({
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: 'nonexistenttxnref',
          vnp_Amount: '1000000',
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_SecureHash: '0'.repeat(128),
        })
        .expect(200);

      expect(badSigRes.body).toEqual(VNPAY_IPN_RESPONSES.INVALID_CHECKSUM);
      expect('statusCode' in (badSigRes.body as Record<string, unknown>)).toBe(false);
      expect('data' in (badSigRes.body as Record<string, unknown>)).toBe(false);

      // 2. Đúng chữ ký nhưng vnp_TxnRef không tồn tại -> RspCode '01'
      const notFoundQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: 'nonexistenttxnref0001',
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
        },
        vnpHashSecret,
      );
      const notFoundRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(notFoundQuery)
        .expect(200);

      expect(notFoundRes.body).toEqual(VNPAY_IPN_RESPONSES.ORDER_NOT_FOUND);

      // 3. Đúng chữ ký & đơn nhưng sai vnp_Amount -> RspCode '04'
      const badAmountQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100 + 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
        },
        vnpHashSecret,
      );
      const badAmountRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(badAmountQuery)
        .expect(200);

      expect(badAmountRes.body).toEqual(VNPAY_IPN_RESPONSES.INVALID_AMOUNT);

      // 4. Hợp lệ lần đầu -> RspCode '00'
      const validQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '14000003',
          vnp_PayDate: '20261219110200',
        },
        vnpHashSecret,
      );
      const confirmRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(validQuery)
        .expect(200);

      expect(confirmRes.body).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      // 5. Hợp lệ lặp lại -> RspCode '02'
      const repeatRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(validQuery)
        .expect(200);

      expect(repeatRes.body).toEqual(VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED);
    });

    it('nên chuyển đơn CANCELLED & UNPAID/EXPIRED sang CANCELLED & REFUND_PENDING khi IPN thành công đến muộn, và Admin confirm-refund chuyển sang REFUNDED', async () => {
      const fixture = await createVnpayOrderFixture();
      const admin = await createTestUser(ctx.dataSource, {
        email: 'admin-refund@plantshop.local',
        role: UserRole.ADMIN,
      });
      const adminToken = await createAccessToken(ctx.app, admin);

      // Khách hủy đơn trước khi IPN về -> CANCELLED & UNPAID
      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${fixture.orderId}/cancel`)
        .set('Authorization', `Bearer ${fixture.customerToken}`)
        .send({ cancelReason: 'Hủy trước khi thanh toán xong' })
        .expect(200);

      const lateIpnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '14000099',
          vnp_PayDate: '20261219110500',
        },
        vnpHashSecret,
      );

      const lateIpnRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(lateIpnQuery)
        .expect(200);

      expect(lateIpnRes.body).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const orderRefundPending = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: fixture.orderId });

      expect(orderRefundPending.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(orderRefundPending.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);
      expect(orderRefundPending.vnpTransactionNo).toBe('14000099');
      expect(orderRefundPending.vnpPayDate).toBe('20261219110500');

      const confirmRefundRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${fixture.orderId}/confirm-refund`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const refundBody = confirmRefundRes.body as ApiSuccessResponse<OrderDetailResponseDto>;
      expect(refundBody.data.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(refundBody.data.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });

    it('nên trả 400 VALIDATION_ERROR khi GET /api/v1/payments/vnpay-return sai chữ ký và chỉ đọc trạng thái đơn (không sửa DB) khi đúng chữ ký', async () => {
      const fixture = await createVnpayOrderFixture();

      const invalidRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-return')
        .query({
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
          vnp_SecureHash: 'f'.repeat(128),
        })
        .expect(400);

      const invalidBody = invalidRes.body as ApiErrorResponse;
      expect(invalidBody.errorCode).toBe(ERROR_CODES.VALIDATION_ERROR);

      const validReturnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: fixture.vnpTxnRef,
          vnp_Amount: String(fixture.totalAmount * 100),
          vnp_ResponseCode: '00',
        },
        vnpHashSecret,
      );

      const validRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-return')
        .query(validReturnQuery)
        .expect(200);

      const returnBody = validRes.body as ApiSuccessResponse<VnpayReturnResponseDto>;
      expect(returnBody.data).toEqual({
        orderId: fixture.orderId,
        vnpResponseCode: '00',
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      });

      const orderInDb = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: fixture.orderId });
      expect(orderInDb.orderStatus).toBe(OrderStatus.PENDING);
      expect(orderInDb.paymentStatus).toBe(PaymentStatus.UNPAID);
    });
  });

  describe('Reviews & Rating Concurrency trên PostgreSQL thật (FR-024, FR-025, NFR-014)', () => {
    async function seedDeliveredOrderForCustomer(
      userId: string,
      product: Product,
    ): Promise<OrderItem> {
      const orderRepo = ctx.dataSource.getRepository(Order);
      const orderItemRepo = ctx.dataSource.getRepository(OrderItem);

      const order = await orderRepo.save(
        orderRepo.create({
          userId,
          receiverName: 'Khách Đã Giao',
          phone: '0912345678',
          address: '100 Hai Bà Trưng, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.DELIVERED,
          paymentStatus: PaymentStatus.PAID,
          subtotal: product.price,
          shippingFee: 30_000,
          usedPoints: 0,
          discountAmount: 0,
          earnedPoints: 0,
          totalAmount: product.price + 30_000,
          cancelReason: null,
          cancelledBy: null,
          vnpTxnRef: null,
          vnpTransactionNo: null,
          vnpPayDate: null,
          paymentExpiresAt: null,
        }),
      );

      return orderItemRepo.save(
        orderItemRepo.create({
          orderId: order.id,
          productId: product.id,
          productName: product.name,
          productType: ProductType.PLANT,
          size: ProductSize.MEDIUM,
          unitPrice: product.price,
          quantity: 1,
        }),
      );
    }

    it('nên tính chính xác avgRating (2 chữ số thập phân) và ratingCount khi chạy Promise.all 2 request POST /api/v1/reviews cho 2 đơn DELIVERED khác nhau của cùng 1 sản phẩm', async () => {
      const customer1 = await createTestUser(ctx.dataSource, {
        email: 'review-c1@plantshop.local',
        fullName: 'Khách 1',
      });
      const customer2 = await createTestUser(ctx.dataSource, {
        email: 'review-c2@plantshop.local',
        fullName: 'Khách 2',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Văn Phòng',
        slug: 'cay-van-phong',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Lưỡi Hổ',
        price: 150_000,
        stock: 10,
      });

      const [orderItem1, orderItem2, token1, token2] = await Promise.all([
        seedDeliveredOrderForCustomer(customer1.id, product),
        seedDeliveredOrderForCustomer(customer2.id, product),
        createAccessToken(ctx.app, customer1),
        createAccessToken(ctx.app, customer2),
      ]);

      const [res1, res2] = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/reviews')
          .set('Authorization', `Bearer ${token1}`)
          .send({
            orderItemId: orderItem1.id,
            rating: 5,
            comment: 'Cây rất khỏe',
          }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/reviews')
          .set('Authorization', `Bearer ${token2}`)
          .send({
            orderItemId: orderItem2.id,
            rating: 4,
            comment: 'Đóng gói ổn',
          }),
      ]);

      expect(res1.status).toBe(201);
      expect(res2.status).toBe(201);

      const updatedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });

      expect(updatedProduct.ratingCount).toBe(2);
      expect(updatedProduct.avgRating).toBe(4.5);
    });

    it('nên trả 404 ORDER_ITEM_NOT_FOUND khi customer khác tạo review cho orderItem không thuộc về mình (Resource Isolation)', async () => {
      const customerA = await createTestUser(ctx.dataSource, {
        email: 'review-owner@plantshop.local',
      });
      const customerB = await createTestUser(ctx.dataSource, {
        email: 'review-other@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Ban Công',
        slug: 'cay-ban-cong',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Hoa Giấy',
        price: 180_000,
        stock: 5,
      });

      const orderItemA = await seedDeliveredOrderForCustomer(customerA.id, product);
      const tokenB = await createAccessToken(ctx.app, customerB);

      const res = await httpRequest(ctx.httpServer)
        .post('/api/v1/reviews')
        .set('Authorization', `Bearer ${tokenB}`)
        .send({
          orderItemId: orderItemA.id,
          rating: 5,
          comment: 'Đánh giá chéo user',
        })
        .expect(404);

      const body = res.body as ApiErrorResponse;
      expect(body.errorCode).toBe(ERROR_CODES.ORDER_ITEM_NOT_FOUND);
    });
  });

  describe('Wishlists & Restock Notification (FR-027, FR-028, BR-016, BR-017, NFR-013)', () => {
    it('nên phát BACK_IN_STOCK notification cho user trong wishlist khi Admin restock sản phẩm từ 0 -> 5, và PATCH /api/v1/notifications/:id/read của user khác trả 404', async () => {
      const customerA = await createTestUser(ctx.dataSource, {
        email: 'wish-a@plantshop.local',
      });
      const customerB = await createTestUser(ctx.dataSource, {
        email: 'wish-b@plantshop.local',
      });
      const admin = await createTestUser(ctx.dataSource, {
        email: 'wish-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Quý Hiếm',
        slug: 'cay-quy-hiem',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Monstera Variegata',
        price: 500_000,
        stock: 0,
        isActive: true,
      });

      const [tokenA, tokenB, adminToken] = await Promise.all([
        createAccessToken(ctx.app, customerA),
        createAccessToken(ctx.app, customerB),
        createAccessToken(ctx.app, admin),
      ]);

      await httpRequest(ctx.httpServer)
        .post(`/api/v1/wishlists/${product.id}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/products/${product.id}/stock`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ delta: 5 })
        .expect(200);

      let notifications: NotificationResponseDto[] = [];
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const notiRes = await httpRequest(ctx.httpServer)
          .get('/api/v1/notifications')
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(200);
        const notiBody = notiRes.body as ApiSuccessResponse<NotificationResponseDto[]>;
        if (notiBody.data.length > 0) {
          notifications = notiBody.data;
          break;
        }
        await waitMs(50);
      }

      expect(notifications).toHaveLength(1);
      expect(notifications[0].type).toBe(NotificationType.BACK_IN_STOCK);
      expect(notifications[0].metadata).toEqual({ productId: product.id });
      expect(notifications[0].isRead).toBe(false);

      const isolationRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/notifications/${notifications[0].id}/read`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);

      const isolationBody = isolationRes.body as ApiErrorResponse;
      expect(isolationBody.errorCode).toBe(ERROR_CODES.NOT_FOUND);
    });

    it('nên KHÔNG phát BACK_IN_STOCK notification khi hủy đơn làm tồn kho tăng từ 0 -> 2 (BR-017)', async () => {
      const customerA = await createTestUser(ctx.dataSource, {
        email: 'cancel-buyer@plantshop.local',
      });
      const customerB = await createTestUser(ctx.dataSource, {
        email: 'cancel-watcher@plantshop.local',
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Để Sàn',
        slug: 'cay-de-san',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Bàng Đài Loan',
        price: 250_000,
        stock: 2,
        isActive: true,
      });

      const [tokenA, tokenB] = await Promise.all([
        createAccessToken(ctx.app, customerA),
        createAccessToken(ctx.app, customerB),
      ]);

      await httpRequest(ctx.httpServer)
        .post(`/api/v1/wishlists/${product.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          items: [{ productId: product.id, quantity: 2 }],
          receiverName: 'Người Mua',
          phone: '0912345678',
          address: '789 Pasteur, Quận 3, TP.HCM',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(201);

      const orderBody = orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>;

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${orderBody.data.id}/cancel`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ cancelReason: 'Không còn nhu cầu' })
        .expect(200);

      const restockedProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      expect(restockedProduct.stock).toBe(2);

      // Chờ ngắn để đảm bảo nếu có async event listener cũng đã chạy xong
      await waitMs(200);

      const notiRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/notifications')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
      const notiBody = notiRes.body as ApiSuccessResponse<NotificationResponseDto[]>;
      expect(notiBody.data).toHaveLength(0);
    });
  });

  describe('M2 Acceptance — Swagger /docs-json Phase 2 Endpoints (NFR-015)', () => {
    it('nên phục vụ OpenAPI JSON tại GET /docs-json với đầy đủ các endpoint Phase 2 (reviews, wishlists, notifications, payments, admin confirm-refund)', async () => {
      const response = await httpRequest(ctx.httpServer).get('/docs-json').expect(200);
      const doc = response.body as OpenApiDocumentLike;

      expect(doc.openapi).toMatch(/^3\./);
      expect(doc.components?.securitySchemes?.bearer).toBeDefined();

      const expectedPhase2Paths = [
        '/api/v1/reviews',
        '/api/v1/products/{id}/reviews',
        '/api/v1/admin/reviews',
        '/api/v1/admin/reviews/{id}/status',
        '/api/v1/wishlists',
        '/api/v1/wishlists/{productId}',
        '/api/v1/notifications',
        '/api/v1/notifications/{id}/read',
        '/api/v1/payments/vnpay-return',
        '/api/v1/payments/vnpay-ipn',
        '/api/v1/admin/orders/{id}/confirm-refund',
      ];

      for (const expectedPath of expectedPhase2Paths) {
        expect(doc.paths[expectedPath]).toBeDefined();
      }
    });
  });

  describe('VNPay IPN vs Customer Cancel Concurrency (P2 Hardening)', () => {
    it('nên đảm bảo IPN thành công luôn trả RspCode 00 và đơn chuyển PAID hoặc REFUND_PENDING khi race song song với cancel', async () => {
      const { customerToken, orderId, vnpTxnRef, totalAmount } = await createVnpayOrderFixture();

      const ipnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_Amount: String(totalAmount * 100),
          vnp_TxnRef: vnpTxnRef,
          vnp_OrderInfo: `Thanh toan don hang ${orderId}`,
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '88776655',
          vnp_PayDate: '20261221170000',
          vnp_BankCode: 'NCB',
        },
        vnpHashSecret,
      );

      const [cancelRes, ipnRes] = await Promise.all([
        httpRequest(ctx.httpServer)
          .patch(`/api/v1/orders/${orderId}/cancel`)
          .set('Authorization', `Bearer ${customerToken}`)
          .send({ cancelReason: 'Race cancel vs IPN' }),
        httpRequest(ctx.httpServer).get('/api/v1/payments/vnpay-ipn').query(ipnQuery),
      ]);

      expect(ipnRes.status).toBe(200);
      expect(ipnRes.body as VnpayIpnResponseDto).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const finalOrder = await ctx.dataSource.getRepository(Order).findOneByOrFail({ id: orderId });
      expect(finalOrder.vnpTransactionNo).toBe('88776655');

      if (cancelRes.status === 200) {
        expect(finalOrder.orderStatus).toBe(OrderStatus.CANCELLED);
        expect(finalOrder.paymentStatus).toBe(PaymentStatus.REFUND_PENDING);
      } else {
        expect(cancelRes.status).toBe(409);
        expect(finalOrder.orderStatus).toBe(OrderStatus.PENDING);
        expect(finalOrder.paymentStatus).toBe(PaymentStatus.PAID);
      }
    });
  });
});
