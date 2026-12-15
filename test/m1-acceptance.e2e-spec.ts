import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ApiSuccessResponse } from '../src/common/interceptors/transform-response.interceptor';
import { runSeed } from '../src/database/seeds/seed';
import {
  SEED_ASSETS,
  SEED_CATEGORIES,
  SEED_DELIVERED_ORDERS,
  SEED_PRODUCTS,
  SEED_USERS,
} from '../src/database/seeds/seed.data';
import { Category } from '../src/modules/categories/entities/category.entity';
import type { HealthCheckResult } from '../src/modules/health/health.service';
import { OrderItem } from '../src/modules/orders/entities/order-item.entity';
import { Order } from '../src/modules/orders/entities/order.entity';
import { ProductImage } from '../src/modules/products/entities/product-image.entity';
import { Product } from '../src/modules/products/entities/product.entity';
import { User } from '../src/modules/users/entities/user.entity';
import {
  createE2eTestApp,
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

describe('M1 Acceptance Criteria (e2e - P1, T-118)', () => {
  let ctx: E2eTestContext;

  beforeAll(async () => {
    ctx = await createE2eTestApp();
  });

  afterAll(async () => {
    await ctx.close();
  });

  describe('Healthcheck (FR-001, NFR-015)', () => {
    it('nên trả 200 OK kèm Unified Response Envelope tại GET /health khi PostgreSQL đang hoạt động', async () => {
      const response = await httpRequest(ctx.httpServer).get('/health').expect(200);
      const body = response.body as ApiSuccessResponse<HealthCheckResult>;

      expect(body.statusCode).toBe(200);
      expect(body.message).toBe('Success');
      expect(body.data.status).toBe('ok');
      expect(body.data.database).toBe('up');
      expect(typeof body.data.timestamp).toBe('string');
    });
  });

  describe('Swagger /docs Contract (NFR-015)', () => {
    it('nên phục vụ OpenAPI JSON tại GET /docs-json với bearerAuth và đầy đủ các nhóm endpoint Phase 1 (auth, users, categories, uploads, products, orders)', async () => {
      const response = await httpRequest(ctx.httpServer).get('/docs-json').expect(200);
      const doc = response.body as OpenApiDocumentLike;

      expect(doc.openapi).toMatch(/^3\./);
      expect(doc.components?.securitySchemes?.bearer).toBeDefined();

      const expectedPaths = [
        '/health',
        '/api/v1/auth/register',
        '/api/v1/auth/login',
        '/api/v1/auth/refresh',
        '/api/v1/auth/logout',
        '/api/v1/users/me',
        '/api/v1/categories',
        '/api/v1/admin/categories',
        '/api/v1/admin/categories/{id}',
        '/api/v1/uploads/products',
        '/api/v1/products',
        '/api/v1/products/recommend',
        '/api/v1/products/{id}',
        '/api/v1/admin/products',
        '/api/v1/admin/products/{id}',
        '/api/v1/admin/products/{id}/stock',
        '/api/v1/orders',
        '/api/v1/orders/{id}',
        '/api/v1/orders/{id}/cancel',
        '/api/v1/admin/orders',
        '/api/v1/admin/orders/{id}',
        '/api/v1/admin/orders/{id}/status',
      ];

      for (const expectedPath of expectedPaths) {
        expect(doc.paths[expectedPath]).toBeDefined();
      }
    });
  });

  describe('Seed Idempotency trên PostgreSQL thật (NFR-015, DM-6)', () => {
    it('nên giữ nguyên số lượng bản ghi users, categories, products, product_images, orders khi chạy runSeed 2 lần liên tiếp trên PostgreSQL thật', async () => {
      await resetTestDatabase(ctx.dataSource);
      const tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'plantshop-e2e-seed-'));

      const readCounts = async () => ({
        users: await ctx.dataSource.getRepository(User).count(),
        categories: await ctx.dataSource.getRepository(Category).count(),
        products: await ctx.dataSource.getRepository(Product).count(),
        productImages: await ctx.dataSource.getRepository(ProductImage).count(),
        orders: await ctx.dataSource.getRepository(Order).count(),
        orderItems: await ctx.dataSource.getRepository(OrderItem).count(),
      });

      try {
        const firstSummary = await runSeed(ctx.dataSource, tempUploadDir);
        const firstCounts = await readCounts();

        const secondSummary = await runSeed(ctx.dataSource, tempUploadDir);
        const secondCounts = await readCounts();

        expect(firstSummary.ordersCount).toBe(SEED_DELIVERED_ORDERS.length);
        expect(secondSummary.ordersCount).toBe(0);
        expect(secondSummary.productImagesCount).toBe(0);

        expect(secondCounts).toEqual(firstCounts);
        expect(firstCounts.users).toBe(SEED_USERS.length);
        expect(firstCounts.categories).toBe(SEED_CATEGORIES.length);
        expect(firstCounts.products).toBe(SEED_PRODUCTS.length);
        expect(firstCounts.productImages).toBe(SEED_ASSETS.length);
        expect(firstCounts.orders).toBe(SEED_DELIVERED_ORDERS.length);
      } finally {
        await fs.rm(tempUploadDir, { recursive: true, force: true });
      }
    });
  });
});
