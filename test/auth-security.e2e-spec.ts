import { ERROR_CODES } from '../src/common/constants/error-codes';
import {
  PaymentMethod,
  ProductSize,
  ProductType,
  UserRole,
} from '../src/common/enums/database.enums';
import type { ApiErrorResponse } from '../src/common/filters/all-exceptions.filter';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import type { RefreshResponseDto } from '../src/modules/auth/dto/auth-response.dto';
import { RefreshToken } from '../src/modules/auth/entities/refresh-token.entity';
import type { PublicProductListItemResponseDto } from '../src/modules/products/dto/product-response.dto';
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

describe('Auth & Security Contracts (e2e - P1, T-118)', () => {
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

  describe('Concurrent Refresh Token & Reuse Detection (FR-004, NFR-005)', () => {
    it('nên cho đúng 1 request 200 OK và 1 request 401 TOKEN_REUSE_DETECTED đồng thời thu hồi toàn bộ phiên của user khi chạy Promise.all 2 request POST /api/v1/auth/refresh cùng 1 refreshToken', async () => {
      const password = 'PlantShop@123';
      const user = await createTestUser(ctx.dataSource, {
        email: 'refresh-race@plantshop.local',
        password,
      });

      const session1 = await loginUser(ctx.httpServer, user.email, password);
      const session2 = await loginUser(ctx.httpServer, user.email, password);

      const responses = await Promise.all([
        httpRequest(ctx.httpServer)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session1.refreshToken }),
        httpRequest(ctx.httpServer)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session1.refreshToken }),
      ]);

      const succeeded = responses.filter((r) => r.status === 200);
      const unauthorized = responses.filter((r) => r.status === 401);

      expect(succeeded).toHaveLength(1);
      expect(unauthorized).toHaveLength(1);

      const okBody = succeeded[0].body as ApiSuccessResponse<RefreshResponseDto>;
      expect(okBody.data.accessToken).toBeTruthy();
      expect(okBody.data.refreshToken).toBeTruthy();

      const errorBody = unauthorized[0].body as ApiErrorResponse;
      expect(errorBody.errorCode).toBe(ERROR_CODES.TOKEN_REUSE_DETECTED);

      const tokens = await ctx.dataSource
        .getRepository(RefreshToken)
        .find({ where: { userId: user.id } });
      expect(tokens.length).toBeGreaterThanOrEqual(2);
      expect(tokens.every((t) => t.revokedAt !== null)).toBe(true);

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session2.refreshToken })
        .expect(401);
    });
  });

  describe('Logout Idempotency vs Reuse (FR-005, NFR-005)', () => {
    it('nên trả 200 OK idempotent khi gọi POST /api/v1/auth/logout lặp lại và trả 401 INVALID_REFRESH_TOKEN (không thu hồi phiên khác) khi gửi lại token đã logout tới /api/v1/auth/refresh', async () => {
      const password = 'PlantShop@123';
      const user = await createTestUser(ctx.dataSource, {
        email: 'logout-test@plantshop.local',
        password,
      });

      const session1 = await loginUser(ctx.httpServer, user.email, password);
      const session2 = await loginUser(ctx.httpServer, user.email, password);

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: session1.refreshToken })
        .expect(200);

      await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/logout')
        .send({ refreshToken: session1.refreshToken })
        .expect(200);

      const reuseRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session1.refreshToken })
        .expect(401);
      expect((reuseRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.INVALID_REFRESH_TOKEN);

      const session2RefreshRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: session2.refreshToken })
        .expect(200);
      expect(
        (session2RefreshRes.body as ApiSuccessResponse<RefreshResponseDto>).data.accessToken,
      ).toBeTruthy();
    });
  });

  describe('Selective Rate Limiting (NFR-002)', () => {
    let rateLimitCtx: E2eTestContext;

    beforeAll(async () => {
      rateLimitCtx = await createE2eTestApp();
    });

    beforeEach(async () => {
      await resetTestDatabase(rateLimitCtx.dataSource);
    });

    afterAll(async () => {
      await rateLimitCtx.close();
    });

    it('nên trả 429 TOO_MANY_REQUESTS khi gọi > 10 lần/phút tới POST /api/v1/auth/login hoặc /api/v1/auth/register từ cùng IP', async () => {
      for (let i = 0; i < 10; i++) {
        await httpRequest(rateLimitCtx.httpServer)
          .post('/api/v1/auth/login')
          .send({ email: 'nobody@plantshop.local', password: 'WrongPassword@1' })
          .expect(401);
      }

      const throttledRes = await httpRequest(rateLimitCtx.httpServer)
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@plantshop.local', password: 'WrongPassword@1' })
        .expect(429);

      expect((throttledRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.TOO_MANY_REQUESTS);
    });

    it('không nên giới hạn 429 khi gọi > 10 lần/phút tới POST /api/v1/orders', async () => {
      const customer = await createTestUser(rateLimitCtx.dataSource, {
        email: 'no-throttle-orders@plantshop.local',
      });
      const category = await createTestCategory(rateLimitCtx.dataSource, {
        name: 'Cây Văn Phòng',
        slug: 'cay-van-phong',
      });
      const product = await createTestProduct(rateLimitCtx.dataSource, category.id, {
        name: 'Lưỡi Hổ',
        price: 120_000,
        stock: 50,
      });
      const token = await createAccessToken(rateLimitCtx.app, customer);

      for (let i = 0; i < 12; i++) {
        await httpRequest(rateLimitCtx.httpServer)
          .post('/api/v1/orders')
          .set('Authorization', `Bearer ${token}`)
          .send({
            items: [{ productId: product.id, quantity: 1 }],
            receiverName: 'Khách Thường Xuyên',
            phone: '0912345678',
            address: '10 Nguyễn Trãi, Quận 5, TP.HCM',
            paymentMethod: PaymentMethod.COD,
          })
          .expect(201);
      }
    });
  });

  describe('Mass Assignment & Query Boolean (NFR-003, FR-012)', () => {
    it('nên trả 400 VALIDATION_ERROR khi gửi role: ADMIN trong POST /api/v1/auth/register hoặc stock: 999 trong PATCH /api/v1/admin/products/:id', async () => {
      const registerRes = await httpRequest(ctx.httpServer)
        .post('/api/v1/auth/register')
        .send({
          email: 'attacker@plantshop.local',
          password: 'Password@123',
          fullName: 'Attacker',
          role: UserRole.ADMIN,
        })
        .expect(400);
      expect((registerRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.VALIDATION_ERROR);

      const admin = await createTestUser(ctx.dataSource, {
        email: 'mass-assign-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
      });
      const product = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Trầu Bà',
        price: 100_000,
        stock: 5,
      });
      const adminToken = await createAccessToken(ctx.app, admin);

      const patchRes = await httpRequest(ctx.httpServer)
        .patch(`/api/v1/admin/products/${product.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ stock: 999 })
        .expect(400);
      expect((patchRes.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.VALIDATION_ERROR);
    });

    it('nên lọc đúng cây isPetFriendly = false khi truy vấn GET /api/v1/products?isPetFriendly=false', async () => {
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Cây Nội Thất',
        slug: 'cay-noi-that',
      });
      await createTestProduct(ctx.dataSource, category.id, {
        name: 'Cau Tiểu Trâm',
        price: 120_000,
        stock: 10,
        isPetFriendly: true,
        toxicityNote: null,
      });
      const toxicPlant = await createTestProduct(ctx.dataSource, category.id, {
        name: 'Lan Ý',
        price: 185_000,
        stock: 10,
        isPetFriendly: false,
        toxicityNote: 'Độc nhẹ với chó mèo',
      });

      const response = await httpRequest(ctx.httpServer)
        .get('/api/v1/products?isPetFriendly=false')
        .expect(200);

      const body = response.body as ApiSuccessResponse<PublicProductListItemResponseDto[]>;
      expect(body.data).toHaveLength(1);
      expect(body.data[0].id).toBe(toxicPlant.id);
      expect(body.data[0].isPetFriendly).toBe(false);
    });
  });

  describe('Upload Security (FR-011, NFR-007)', () => {
    it('nên trả 400 INVALID_FILE_TYPE khi upload file đuôi .png nhưng magic bytes giả mạo', async () => {
      const admin = await createTestUser(ctx.dataSource, {
        email: 'upload-mime-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const adminToken = await createAccessToken(ctx.app, admin);

      const response = await httpRequest(ctx.httpServer)
        .post('/api/v1/uploads/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', Buffer.from('not-a-valid-png-content'), {
          filename: 'fake.png',
          contentType: 'image/png',
        })
        .expect(400);

      expect((response.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.INVALID_FILE_TYPE);
    });

    it('nên trả 400 FILE_TOO_LARGE khi upload ảnh vượt quá 5MB', async () => {
      const admin = await createTestUser(ctx.dataSource, {
        email: 'upload-size-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const adminToken = await createAccessToken(ctx.app, admin);
      const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1, 0x89);

      const response = await httpRequest(ctx.httpServer)
        .post('/api/v1/uploads/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('file', oversizedBuffer, {
          filename: 'oversized.png',
          contentType: 'image/png',
        })
        .expect(400);

      expect((response.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.FILE_TOO_LARGE);
    });

    it('nên trả 400 INVALID_IMAGE_KEY khi tạo sản phẩm với imageKey không tồn tại trên UPLOAD_DIR', async () => {
      const admin = await createTestUser(ctx.dataSource, {
        email: 'invalid-key-admin@plantshop.local',
        role: UserRole.ADMIN,
      });
      const category = await createTestCategory(ctx.dataSource, {
        name: 'Chậu Cây',
        slug: 'chau-cay',
      });
      const adminToken = await createAccessToken(ctx.app, admin);

      const response = await httpRequest(ctx.httpServer)
        .post('/api/v1/admin/products')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          categoryId: category.id,
          name: 'Chậu Gốm Kiểm Thử',
          description: 'Mô tả chậu gốm',
          productType: ProductType.POT,
          price: 100_000,
          size: ProductSize.MEDIUM,
          imageKeys: ['products/00000000-0000-4000-8000-000000000999.jpg'],
        })
        .expect(400);

      expect((response.body as ApiErrorResponse).errorCode).toBe(ERROR_CODES.INVALID_IMAGE_KEY);
    });
  });
});
