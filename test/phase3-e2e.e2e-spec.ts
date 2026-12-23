import { ConfigService } from '@nestjs/config';
import { ERROR_CODES } from '../src/common/constants/error-codes';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  UserRole,
} from '../src/common/enums/database.enums';
import type { ApiErrorResponse } from '../src/common/filters/all-exceptions.filter';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import { hmacSha512Hex, sha256Hex } from '../src/common/utils/crypto.util';
import type {
  LoginResponseDto,
  RequestVerifyEmailResponseDto,
  VerifyEmailResponseDto,
} from '../src/modules/auth/dto/auth-response.dto';
import { RefreshToken } from '../src/modules/auth/entities/refresh-token.entity';
import { EmailVerificationMailerService } from '../src/modules/auth/services/email-verification-mailer.service';
import { GoogleTokenVerifierService } from '../src/modules/auth/services/google-token-verifier.service';
import type { CreateOrderResponseDto } from '../src/modules/orders/dto/order-response.dto';
import { Order } from '../src/modules/orders/entities/order.entity';
import { VNPAY_IPN_RESPONSES } from '../src/modules/payments/payments.constants';
import { Product } from '../src/modules/products/entities/product.entity';
import type { UserProfileResponseDto } from '../src/modules/users/dto/user-profile-response.dto';
import { User } from '../src/modules/users/entities/user.entity';
import {
  createAccessToken,
  createE2eTestApp,
  createTestCategory,
  createTestProduct,
  createTestUser,
  httpRequest,
  loginUser,
  resetTestDatabase,
  type E2eTestContext,
} from './utils/e2e-test-app.helper';

jest.setTimeout(30_000);

interface OpenApiSchemaLike {
  properties?: Record<string, unknown>;
}

interface OpenApiDocumentLike {
  openapi: string;
  components?: {
    securitySchemes?: Record<string, unknown>;
    schemas?: Record<string, OpenApiSchemaLike>;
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

/**
 * Bộ Integration / E2E Tests Phase 3 trên PostgreSQL thật (`T-304`, `NFR-014`).
 *
 * Bao phủ:
 * - Green Points (`US-14`, `BR-004`..`BR-007`): ví dụ chuẩn `520k`/`50` điểm, validation lỗi điểm,
 *   hoàn điểm khi hủy đơn (Customer / Admin / VNPay IPN fail), cộng điểm 1 lần khi `DELIVERED`,
 *   và tranh chấp số dư điểm đồng thời (`Promise.all`).
 * - Google OAuth 2.0 (`US-08`, `FR-007`, `BR-027`): `email_verified=false`, tạo user mới & đăng nhập lại,
 *   chống pre-hijacking (xóa `password_hash`, xóa verify token, thu hồi toàn bộ `refresh_tokens`),
 *   liên kết email đã verify và `409 GOOGLE_ACCOUNT_CONFLICT`.
 * - Email Verification (`US-09`, `FR-008`, `BR-028`): gửi yêu cầu xác thực (`CUSTOMER` vs `ADMIN` 403),
 *   xác thực idempotent (`200`), token sai/hết hạn (`400 INVALID_VERIFY_TOKEN`), và chưa verify vẫn đặt hàng bình thường.
 * - Swagger `/docs-json` đủ các endpoint Phase 3 (`NFR-015`).
 */
describe('Phase 3 Integration & M3 Acceptance (e2e - P3, T-304)', () => {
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

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('Green Points — US-14 (BR-004..BR-007, FR-016, FR-018, FR-019)', () => {
    it('nên tính đúng ví dụ chuẩn PRD (520k / 50 điểm -> giảm 50k, ship 0, tổng 470k, tích 23 điểm) và trừ điểm ngay khi tạo đơn (BR-004..BR-007)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'points-prd@plantshop.local',
        greenPoints: 80,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that-p3-1',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Monstera Deliciosa',
        price: 260_000,
        stock: 10,
      });
      const customerToken = await createAccessToken(ctx.app, customer);

      const createRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 2 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 50,
        })
        .expect(201);

      const orderBody = createRes.body as ApiSuccessResponse<CreateOrderResponseDto>;
      expect(orderBody.data.subtotal).toBe(520_000);
      expect(orderBody.data.discountAmount).toBe(50_000);
      expect(orderBody.data.shippingFee).toBe(0);
      expect(orderBody.data.totalAmount).toBe(470_000);
      expect(orderBody.data.usedPoints).toBe(50);
      expect(orderBody.data.earnedPoints).toBe(23);

      const meRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      const meBody = meRes.body as ApiSuccessResponse<UserProfileResponseDto>;
      expect(meBody.data.greenPoints).toBe(30);

      const dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });
      expect(dbUser.greenPoints).toBe(30);
    });

    it('nên trả 400 POINTS_EXCEED_LIMIT / POINTS_NOT_ENOUGH và không trừ kho hay điểm khi vượt hạn mức hoặc thiếu số dư (BR-004)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'points-invalid@plantshop.local',
        greenPoints: 10,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Để Bàn',
        slug: 'cay-de-ban-p3-2',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Kim Tiền',
        price: 200_000,
        stock: 5,
      });
      const customerToken = await createAccessToken(ctx.app, customer);

      // subtotal = 200_000 => maxUsedPoints = floor(200_000 / 10_000) = 20; usedPoints = 21 => POINTS_EXCEED_LIMIT
      const exceedRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 21,
        })
        .expect(400);

      const exceedBody = exceedRes.body as ApiErrorResponse;
      expect(exceedBody.errorCode).toBe(ERROR_CODES.POINTS_EXCEED_LIMIT);

      // usedPoints = 15 <= maxUsedPoints (20) nhưng > user.greenPoints (10) => POINTS_NOT_ENOUGH
      const notEnoughRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 15,
        })
        .expect(400);

      const notEnoughBody = notEnoughRes.body as ApiErrorResponse;
      expect(notEnoughBody.errorCode).toBe(ERROR_CODES.POINTS_NOT_ENOUGH);

      const dbProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      const dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });

      expect(dbProduct.stock).toBe(5);
      expect(dbUser.greenPoints).toBe(10);
    });

    it('nên hoàn 100% usedPoints và tồn kho khi hủy đơn (Customer hủy, Admin hủy sau CONFIRMED, VNPay IPN thất bại) (BR-007)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'points-refund@plantshop.local',
        greenPoints: 100,
      });
      const admin = await createTestUser(ctx.dataSource, {
        email: 'admin-refund@plantshop.local',
        role: UserRole.ADMIN,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Phong Thủy',
        slug: 'cay-phong-thuy-p3-3',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Lưỡi Hổ',
        price: 300_000,
        stock: 10,
      });
      const customerToken = await createAccessToken(ctx.app, customer);
      const adminToken = await createAccessToken(ctx.app, admin);

      // 1. Customer hủy đơn COD dùng 20 điểm
      const codOrder1Res = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 20,
        })
        .expect(201);
      const codOrder1 = (codOrder1Res.body as ApiSuccessResponse<CreateOrderResponseDto>).data;

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/orders/${codOrder1.id}/cancel`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ cancelReason: 'Đổi ý mua sản phẩm khác' })
        .expect(200);

      let dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });
      let dbProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });
      expect(dbUser.greenPoints).toBe(100);
      expect(dbProduct.stock).toBe(10);

      // 2. Admin chuyển CONFIRMED rồi hủy đơn COD dùng 25 điểm
      const codOrder2Res = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 25,
        })
        .expect(201);
      const codOrder2 = (codOrder2Res.body as ApiSuccessResponse<CreateOrderResponseDto>).data;

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${codOrder2.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: OrderStatus.CONFIRMED })
        .expect(200);

      await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${codOrder2.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: OrderStatus.CANCELLED, cancelReason: 'Hết hàng đột xuất' })
        .expect(200);

      dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });
      dbProduct = await ctx.dataSource.getRepository(Product).findOneByOrFail({ id: product.id });
      expect(dbUser.greenPoints).toBe(100);
      expect(dbProduct.stock).toBe(10);

      // 3. VNPay IPN thất bại (vnp_ResponseCode = '24') hoàn 100% 30 điểm và tồn kho
      const vnpayOrderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.VNPAY,
          usedPoints: 30,
        })
        .expect(201);
      const vnpayOrderDto = (vnpayOrderRes.body as ApiSuccessResponse<CreateOrderResponseDto>).data;
      const savedVnpayOrder = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: vnpayOrderDto.id });

      if (!savedVnpayOrder.vnpTxnRef) {
        throw new Error('VNPAY order missing vnpTxnRef');
      }

      const failedIpnQuery = signVnpayQuery(
        {
          vnp_TmnCode: vnpTmnCode,
          vnp_TxnRef: savedVnpayOrder.vnpTxnRef,
          vnp_Amount: String(vnpayOrderDto.totalAmount * 100),
          vnp_ResponseCode: '24',
          vnp_TransactionStatus: '02',
          vnp_TransactionNo: '14000099',
          vnp_PayDate: '20261223110000',
          vnp_OrderInfo: `Thanh toan don hang ${savedVnpayOrder.id}`,
        },
        vnpHashSecret,
      );

      const ipnRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/payments/vnpay-ipn')
        .query(failedIpnQuery)
        .expect(200);

      expect(ipnRes.body).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const finalVnpayOrder = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: savedVnpayOrder.id });
      dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });
      dbProduct = await ctx.dataSource.getRepository(Product).findOneByOrFail({ id: product.id });

      expect(finalVnpayOrder.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(finalVnpayOrder.paymentStatus).toBe(PaymentStatus.FAILED);
      expect(dbUser.greenPoints).toBe(100);
      expect(dbProduct.stock).toBe(10);
    });

    it('nên cộng earnedPoints đúng 1 lần khi Admin chuyển SHIPPING -> DELIVERED và đặt is_points_awarded = true (BR-006)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'points-delivered@plantshop.local',
        greenPoints: 80,
      });
      const admin = await createTestUser(ctx.dataSource, {
        email: 'admin-delivered@plantshop.local',
        role: UserRole.ADMIN,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Văn Phòng',
        slug: 'cay-van-phong-p3-4',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Bàng Singapore',
        price: 260_000,
        stock: 10,
      });
      const customerToken = await createAccessToken(ctx.app, customer);
      const adminToken = await createAccessToken(ctx.app, admin);

      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 2 }],
          receiverName: 'Nguyễn Văn A',
          phone: '0912345678',
          address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
          usedPoints: 50,
        })
        .expect(201);
      const orderDto = (orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>).data;
      expect(orderDto.earnedPoints).toBe(23);

      for (const nextStatus of [
        OrderStatus.CONFIRMED,
        OrderStatus.SHIPPING,
        OrderStatus.DELIVERED,
      ]) {
        await httpRequest(ctx.httpServer)
          .patch(`/api/v1/admin/orders/${orderDto.id}/status`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ status: nextStatus })
          .expect(200);
      }

      const deliveredOrder = await ctx.dataSource
        .getRepository(Order)
        .findOneByOrFail({ id: orderDto.id });
      const userAfterDelivered = await ctx.dataSource
        .getRepository(User)
        .findOneByOrFail({ id: customer.id });

      expect(deliveredOrder.orderStatus).toBe(OrderStatus.DELIVERED);
      expect(deliveredOrder.isPointsAwarded).toBe(true);
      expect(userAfterDelivered.greenPoints).toBe(53);

      const duplicateDeliveredRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/orders/${orderDto.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: OrderStatus.DELIVERED })
        .expect(409);

      const dupBody = duplicateDeliveredRes.body as ApiErrorResponse;
      expect(dupBody.errorCode).toBe(ERROR_CODES.INVALID_ORDER_TRANSITION);

      const userAfterDuplicate = await ctx.dataSource
        .getRepository(User)
        .findOneByOrFail({ id: customer.id });
      expect(userAfterDuplicate.greenPoints).toBe(53);
    });

    it('nên chống race condition trừ điểm bằng SELECT FOR UPDATE khi 2 đơn dùng chung số dư điểm chạy đồng thời (BR-004, NFR-008)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'points-race@plantshop.local',
        greenPoints: 50,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Cảnh Cao Cấp',
        slug: 'cay-canh-cao-cap-p3-5',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Trầu Bà Nam Mỹ',
        price: 500_000,
        stock: 10,
      });
      const customerToken = await createAccessToken(ctx.app, customer);

      const payload = {
        items: [{ productId: product.id, quantity: 1 }],
        receiverName: 'Nguyễn Văn A',
        phone: '0912345678',
        address: '123 Nguyễn Huệ, Quận 1, TP.HCM',
        paymentMethod: PaymentMethod.COD,
        usedPoints: 40,
      };

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${customerToken}`)
          .send(payload),
        httpRequest(ctx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${customerToken}`)
          .send(payload),
      ]);

      const created = responses.filter((res) => res.status === 201);
      const rejected = responses.filter((res) => res.status === 400);

      expect(created).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0].body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.POINTS_NOT_ENOUGH);

      const dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: customer.id });
      const dbProduct = await ctx.dataSource
        .getRepository(Product)
        .findOneByOrFail({ id: product.id });

      expect(dbUser.greenPoints).toBe(10);
      expect(dbProduct.stock).toBe(9);
    });
  });

  describe('Google OAuth 2.0 — US-08 (FR-007, BR-027, test-plan.md §4.1)', () => {
    it('nên trả 401 GOOGLE_EMAIL_NOT_VERIFIED khi Google trả email_verified = false (FR-007, BR-027)', async () => {
      const verifier = ctx.app.get(GoogleTokenVerifierService);
      jest.spyOn(verifier, 'verifyIdToken').mockResolvedValueOnce({
        sub: 'google-sub-unverified',
        email: 'unverified-google@example.com',
        emailVerified: false,
        name: 'Unverified Google User',
      });

      const res = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'unverified-token' })
        .expect(401);

      const errBody = res.body as ApiErrorResponse;
      expect(errBody.errorCode).toBe(ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED);

      const userCount = await ctx.dataSource.getRepository(User).count();
      expect(userCount).toBe(0);
    });

    it('nên tạo tài khoản CUSTOMER mới (password_hash = null, is_email_verified = true) ở lần đầu và đăng nhập thẳng ở lần sau theo google_id (FR-007, BR-027)', async () => {
      const verifier = ctx.app.get(GoogleTokenVerifierService);
      jest.spyOn(verifier, 'verifyIdToken').mockResolvedValue({
        sub: 'google-sub-new',
        email: 'NewUser@Example.com',
        emailVerified: true,
        name: 'New Google User',
      });

      const firstRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'valid-google-token-1' })
        .expect(200);

      const firstBody = firstRes.body as ApiSuccessResponse<LoginResponseDto>;
      expect(firstBody.data.accessToken).toBeTruthy();
      expect(firstBody.data.refreshToken).toBeTruthy();
      expect(firstBody.data.user.email).toBe('newuser@example.com');
      expect(firstBody.data.user.role).toBe(UserRole.CUSTOMER);

      const dbUser = await ctx.dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id: firstBody.data.user.id })
        .getOneOrFail();

      expect(dbUser.email).toBe('newuser@example.com');
      expect(dbUser.passwordHash).toBeNull();
      expect(dbUser.googleId).toBe('google-sub-new');
      expect(dbUser.isEmailVerified).toBe(true);
      expect(dbUser.role).toBe(UserRole.CUSTOMER);

      const secondRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'valid-google-token-2' })
        .expect(200);

      const secondBody = secondRes.body as ApiSuccessResponse<LoginResponseDto>;
      expect(secondBody.data.user.id).toBe(firstBody.data.user.id);

      const totalUsers = await ctx.dataSource.getRepository(User).count();
      expect(totalUsers).toBe(1);
    });

    it('nên chống pre-hijacking khi email chưa verify: xóa password_hash, xóa verify token, thu hồi refresh_tokens cũ và chặn login mật khẩu cũ (BR-027, test-plan.md §4.1)', async () => {
      const oldPassword = 'OldPassword@123';
      const user = await createTestUser(ctx.dataSource, {
        email: 'prehijack@example.com',
        password: oldPassword,
        isEmailVerified: false,
        emailVerifyTokenHash: sha256Hex('pending-verify-token'),
        emailVerifyExpiresAt: new Date(Date.now() + 3_600_000),
      });

      const oldTokens = await loginUser(ctx.httpServer, user.email, oldPassword);

      const verifier = ctx.app.get(GoogleTokenVerifierService);
      jest.spyOn(verifier, 'verifyIdToken').mockResolvedValueOnce({
        sub: 'google-sub-hijack-safe',
        email: user.email,
        emailVerified: true,
        name: 'Real Owner',
      });

      const googleRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'valid-google-token-hijack' })
        .expect(200);

      const googleBody = googleRes.body as ApiSuccessResponse<LoginResponseDto>;
      expect(googleBody.data.accessToken).toBeTruthy();
      expect(googleBody.data.refreshToken).toBeTruthy();
      expect(googleBody.data.user.id).toBe(user.id);

      const updatedUser = await ctx.dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .addSelect('user.emailVerifyTokenHash')
        .where('user.id = :id', { id: user.id })
        .getOneOrFail();

      expect(updatedUser.passwordHash).toBeNull();
      expect(updatedUser.emailVerifyTokenHash).toBeNull();
      expect(updatedUser.emailVerifyExpiresAt).toBeNull();
      expect(updatedUser.googleId).toBe('google-sub-hijack-safe');
      expect(updatedUser.isEmailVerified).toBe(true);

      const oldRefreshRecord = await ctx.dataSource
        .getRepository(RefreshToken)
        .findOneByOrFail({ tokenHash: sha256Hex(oldTokens.refreshToken) });
      expect(oldRefreshRecord.revokedAt).not.toBeNull();

      const oldPasswordLoginRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/login')
        .send({ email: user.email, password: oldPassword })
        .expect(401);
      expect((oldPasswordLoginRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.INVALID_CREDENTIALS,
      );

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: oldTokens.refreshToken })
        .expect(401);
    });

    it('nên liên kết google_id giữ nguyên password_hash khi email đã verify và trả 409 GOOGLE_ACCOUNT_CONFLICT nếu đã gắn google_id khác (BR-027)', async () => {
      const password = 'VerifiedPassword@123';
      const user = await createTestUser(ctx.dataSource, {
        email: 'verified-link@example.com',
        password,
        isEmailVerified: true,
        googleId: null,
      });

      const verifier = ctx.app.get(GoogleTokenVerifierService);
      const verifySpy = jest.spyOn(verifier, 'verifyIdToken');

      verifySpy.mockResolvedValueOnce({
        sub: 'google-sub-linked',
        email: user.email,
        emailVerified: true,
        name: 'Verified Owner',
      });

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'valid-google-link-token' })
        .expect(200);

      const linkedUser = await ctx.dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id: user.id })
        .getOneOrFail();

      expect(linkedUser.googleId).toBe('google-sub-linked');
      expect(linkedUser.passwordHash).toBeTruthy();

      // Vẫn đăng nhập được bằng mật khẩu cũ vì email đã verify trước đó
      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/login')
        .send({ email: user.email, password })
        .expect(200);

      // Gọi Google OAuth lần nữa với google_id khác -> 409 GOOGLE_ACCOUNT_CONFLICT
      verifySpy.mockResolvedValueOnce({
        sub: 'google-sub-other',
        email: user.email,
        emailVerified: true,
        name: 'Another Google Account',
      });

      const conflictRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/google')
        .send({ idToken: 'valid-google-conflict-token' })
        .expect(409);

      expect((conflictRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT,
      );

      const unchangedUser = await ctx.dataSource
        .getRepository(User)
        .findOneByOrFail({ id: user.id });
      expect(unchangedUser.googleId).toBe('google-sub-linked');
    });
  });

  describe('Email Verification — US-09 (FR-008, BR-028)', () => {
    it('nên gửi link xác thực lưu SHA-256 hash 24h cho CUSTOMER, không lộ hash qua /users/me và chặn ADMIN bằng 403 (FR-008, BR-028)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'verify-req@plantshop.local',
        isEmailVerified: false,
      });
      const admin = await createTestUser(ctx.dataSource, {
        email: 'admin-verify-req@plantshop.local',
        role: UserRole.ADMIN,
        isEmailVerified: false,
      });
      const customerToken = await createAccessToken(ctx.app, customer);
      const adminToken = await createAccessToken(ctx.app, admin);

      const mailer = ctx.app.get(EmailVerificationMailerService);
      const sendSpy = jest.spyOn(mailer, 'sendVerificationEmail').mockResolvedValue(undefined);

      const beforeRequestMs = Date.now();
      const requestRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/verify-email/request')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      const reqBody = requestRes.body as ApiSuccessResponse<RequestVerifyEmailResponseDto>;
      expect(reqBody.data.sent).toBe(true);
      expect(sendSpy).toHaveBeenCalledTimes(1);

      const [mailInput] = sendSpy.mock.calls[0];
      expect(mailInput.to).toBe(customer.email);

      const parsedUrl = new URL(mailInput.verifyUrl);
      const rawToken = parsedUrl.searchParams.get('token');
      expect(rawToken).toMatch(/^[a-f0-9]{64}$/);

      const dbUser = await ctx.dataSource
        .getRepository(User)
        .createQueryBuilder('user')
        .addSelect('user.emailVerifyTokenHash')
        .where('user.id = :id', { id: customer.id })
        .getOneOrFail();

      expect(dbUser.emailVerifyTokenHash).toBe(sha256Hex(rawToken ?? ''));
      expect(dbUser.emailVerifyExpiresAt).not.toBeNull();

      const ttlMs = (dbUser.emailVerifyExpiresAt?.getTime() ?? 0) - beforeRequestMs;
      const twentyFourHoursMs = 24 * 60 * 60 * 1000;
      expect(ttlMs).toBeGreaterThan(twentyFourHoursMs - 60_000);
      expect(ttlMs).toBeLessThanOrEqual(twentyFourHoursMs + 60_000);

      const meRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      const meData = (meRes.body as ApiSuccessResponse<Record<string, unknown>>).data;
      expect(meData).not.toHaveProperty('emailVerifyTokenHash');
      expect(meData).not.toHaveProperty('passwordHash');

      const adminRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/verify-email/request')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);
      expect((adminRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.FORBIDDEN);
    });

    it('nên xác thực email thành công và xử lý idempotent 200 khi gọi lại GET /api/v1/auth/verify-email với cùng token (FR-008, BR-028)', async () => {
      const customer = await createTestUser(ctx.dataSource, {
        email: 'verify-idempotent@plantshop.local',
        isEmailVerified: false,
      });
      const customerToken = await createAccessToken(ctx.app, customer);

      const mailer = ctx.app.get(EmailVerificationMailerService);
      const sendSpy = jest.spyOn(mailer, 'sendVerificationEmail').mockResolvedValue(undefined);

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/verify-email/request')
        .set('Authorization', `Bearer ${customerToken}`)
        .expect(200);

      const [mailInput] = sendSpy.mock.calls[0];
      const rawToken = new URL(mailInput.verifyUrl).searchParams.get('token');
      if (!rawToken) {
        throw new Error('Missing raw token in verifyUrl');
      }

      const firstVerifyRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/auth/verify-email')
        .query({ token: rawToken })
        .expect(200);
      expect((firstVerifyRes.body as ApiSuccessResponse<VerifyEmailResponseDto>).data).toEqual({
        verified: true,
      });

      const verifiedUser = await ctx.dataSource
        .getRepository(User)
        .findOneByOrFail({ id: customer.id });
      expect(verifiedUser.isEmailVerified).toBe(true);
      expect(verifiedUser.emailVerifyExpiresAt).toBeNull();

      // Gọi lặp lần 2 với cùng token (idempotent 200)
      const secondVerifyRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/auth/verify-email')
        .query({ token: rawToken })
        .expect(200);
      expect((secondVerifyRes.body as ApiSuccessResponse<VerifyEmailResponseDto>).data).toEqual({
        verified: true,
      });
    });

    it('nên trả 400 INVALID_VERIFY_TOKEN khi token không tồn tại hoặc đã hết hạn 24h (FR-008, BR-028)', async () => {
      const missingTokenRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/auth/verify-email')
        .query({ token: 'non-existent-token' })
        .expect(400);
      expect((missingTokenRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );

      const expiredRawToken = 'expired-raw-token-value';
      const user = await createTestUser(ctx.dataSource, {
        email: 'verify-expired@plantshop.local',
        isEmailVerified: false,
        emailVerifyTokenHash: sha256Hex(expiredRawToken),
        emailVerifyExpiresAt: new Date(Date.now() - 60_000),
      });

      const expiredRes = await httpRequest(ctx.httpServer)
        .get('/api/v1/auth/verify-email')
        .query({ token: expiredRawToken })
        .expect(400);
      expect((expiredRes.body as ApiErrorResponse).errorCode).toBe(
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );

      const dbUser = await ctx.dataSource.getRepository(User).findOneByOrFail({ id: user.id });
      expect(dbUser.isEmailVerified).toBe(false);
    });

    it('nên cho phép khách hàng có is_email_verified = false đặt hàng bình thường 201 Created (BR-028)', async () => {
      const unverifiedCustomer = await createTestUser(ctx.dataSource, {
        email: 'unverified-order@plantshop.local',
        isEmailVerified: false,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Ban Công',
        slug: 'cay-ban-cong-p3-order',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cây Hoa Giấy',
        price: 180_000,
        stock: 5,
      });
      const customerToken = await createAccessToken(ctx.app, unverifiedCustomer);

      const orderRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          items: [{ productId: product.id, quantity: 1 }],
          receiverName: 'Nguyễn Văn B',
          phone: '0987654321',
          address: '456 Lê Lợi, Quận 1, TP.HCM',
          paymentMethod: PaymentMethod.COD,
        })
        .expect(201);

      const orderBody = orderRes.body as ApiSuccessResponse<CreateOrderResponseDto>;
      expect(orderBody.data.orderStatus).toBe(OrderStatus.PENDING);
      expect(orderBody.data.userId).toBe(unverifiedCustomer.id);
    });
  });

  describe('M3 Acceptance — Swagger /docs-json Phase 3 Endpoints (NFR-015)', () => {
    it('nên phục vụ OpenAPI JSON tại GET /docs-json với đầy đủ các endpoint Phase 3 và trường usedPoints trên CreateOrderDto (NFR-015)', async () => {
      const response = await httpRequest(ctx.httpServer).get('/docs-json').expect(200);
      const doc = response.body as OpenApiDocumentLike;

      expect(doc.openapi).toMatch(/^3\./);
      expect(doc.components?.securitySchemes?.bearer).toBeDefined();

      const expectedPhase3Paths = [
        '/api/v1/auth/google',
        '/api/v1/auth/verify-email/request',
        '/api/v1/auth/verify-email',
      ];

      for (const expectedPath of expectedPhase3Paths) {
        expect(doc.paths[expectedPath]).toBeDefined();
      }

      expect(doc.components?.schemas?.CreateOrderDto?.properties?.usedPoints).toBeDefined();
    });
  });
});
