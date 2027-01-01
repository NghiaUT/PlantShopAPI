import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { resolve } from 'node:path';
import { RequestMethod } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import * as dotenv from 'dotenv';
import helmet from 'helmet';
import * as supertest from 'supertest';
import type TestAgent from 'supertest/lib/agent';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../../src/common/enums/database.enums';
import type { ApiSuccessResponse } from '../../src/common/interceptors/transform-response.interceptor';
import { createGlobalValidationPipe } from '../../src/common/pipes/validation.pipe';
import { Category } from '../../src/modules/categories/entities/category.entity';
import { Product } from '../../src/modules/products/entities/product.entity';
import { buildProductSearchText } from '../../src/modules/products/utils/product-attributes.util';
import { User } from '../../src/modules/users/entities/user.entity';

/**
 * Helper CommonJS-safe cho `supertest` vì `tsconfig.json` bật `"module": "commonjs"` không có `esModuleInterop`.
 */
type SupertestCallable = (app: Server) => TestAgent<supertest.Test>;

export const httpRequest: SupertestCallable =
  typeof supertest === 'function'
    ? supertest
    : ((supertest as unknown as { default: SupertestCallable }).default ??
      (supertest as unknown as SupertestCallable));

/**
 * Ngữ cảnh ứng dụng NestJS dùng cho các file Integration/E2E tests (`T-118`, `NFR-014`).
 */
export interface E2eTestContext {
  app: NestExpressApplication;
  dataSource: DataSource;
  httpServer: Server;
  uploadDir: string;
  close: () => Promise<void>;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface CreateTestUserInput {
  email: string;
  password?: string | null;
  fullName?: string;
  role?: UserRole;
  isEmailVerified?: boolean;
  greenPoints?: number;
  googleId?: string | null;
  emailVerifyTokenHash?: string | null;
  emailVerifyExpiresAt?: Date | null;
}

export interface CreateTestCategoryInput {
  name: string;
  slug: string;
  isActive?: boolean;
}

export type CreateTestProductInput = Partial<Product> & {
  name: string;
  price: number;
  stock: number;
};

/**
 * Khởi tạo `NestExpressApplication` bám sát cấu hình `src/main.ts` để chạy Supertest trên PostgreSQL thật.
 */
export async function createE2eTestApp(): Promise<E2eTestContext> {
  const envTestPath = resolve(process.cwd(), '.env.test.local');
  const envPath = resolve(process.cwd(), '.env');

  if (existsSync(envTestPath)) {
    dotenv.config({ path: envTestPath, quiet: true });
  }
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath, quiet: true });
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !/^postgres(ql)?:\/\//i.test(databaseUrl)) {
    throw new Error(
      'E2E test yêu cầu biến môi trường DATABASE_URL trỏ tới PostgreSQL thật (postgres:// hoặc postgresql://).',
    );
  }

  const moduleRef: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>();
  const configService = app.get(ConfigService);
  const uploadDir = resolve(configService.get<string>('UPLOAD_DIR', './uploads'));

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'llms.txt', method: RequestMethod.GET },
    ],
  });
  app.useStaticAssets(uploadDir, { prefix: '/uploads/' });
  app.useGlobalPipes(createGlobalValidationPipe());

  const documentConfig = new DocumentBuilder()
    .setTitle('Plant Shop API')
    .setDescription('Plant Shop API documentation')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, documentConfig);
  SwaggerModule.setup('docs', app, documentFactory);

  await app.init();

  const dataSource = app.get(DataSource);
  const httpServer = app.getHttpServer();

  return {
    app,
    dataSource,
    httpServer,
    uploadDir,
    close: () => app.close(),
  };
}

/**
 * Dọn sạch dữ liệu toàn bộ 16 bảng (Phase 1–4) giữa các test case để đảm bảo tính cô lập trên PostgreSQL thật.
 */
export async function resetTestDatabase(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'TRUNCATE TABLE "care_logs", "care_plans", "shopping_plan_items", "shopping_plans", "agent_audit_logs", "agent_tokens", "notifications", "wishlists", "reviews", "order_items", "orders", "product_images", "products", "categories", "refresh_tokens", "users" RESTART IDENTITY CASCADE',
  );
}

/**
 * Đăng nhập nhanh qua `POST /api/v1/auth/login` để lấy cặp token dùng cho các kịch bản E2E.
 */
export async function loginUser(
  httpServer: Server,
  email: string,
  password: string,
): Promise<AuthTokens> {
  const response = await httpRequest(httpServer)
    .post('/api/v1/auth/login')
    .send({ email, password })
    .expect(200);

  const body = response.body as ApiSuccessResponse<AuthTokens>;
  const { accessToken, refreshToken } = body.data;

  if (!accessToken || !refreshToken) {
    throw new Error('Phản hồi /api/v1/auth/login thiếu accessToken hoặc refreshToken.');
  }

  return { accessToken, refreshToken };
}

/**
 * Ký nhanh access token cho user test để tránh chạm `ThrottlerGuard` (`10 req/phút/IP`) trên `POST /auth/login`.
 */
export async function createAccessToken(
  app: NestExpressApplication,
  user: Pick<User, 'id' | 'email' | 'role'>,
): Promise<string> {
  const jwtService = app.get(JwtService);
  const configService = app.get(ConfigService);
  const secret = configService.getOrThrow<string>('JWT_ACCESS_SECRET');
  const expiresIn = configService.get<string>('JWT_ACCESS_EXPIRES', '15m');

  return jwtService.signAsync(
    { sub: user.id, email: user.email, role: user.role },
    { secret, expiresIn: expiresIn as JwtSignOptions['expiresIn'] },
  );
}

/**
 * Tạo nhanh user test trực tiếp trong PostgreSQL.
 */
export async function createTestUser(
  dataSource: DataSource,
  overrides: CreateTestUserInput,
): Promise<User> {
  const userRepo = dataSource.getRepository(User);
  const passwordHash =
    overrides.password === null
      ? null
      : await bcrypt.hash(overrides.password ?? 'PlantShop@123', 4);

  const user = userRepo.create({
    email: overrides.email.trim().toLowerCase(),
    passwordHash,
    fullName: overrides.fullName ?? 'Test User',
    role: overrides.role ?? UserRole.CUSTOMER,
    greenPoints: overrides.greenPoints ?? 0,
    isEmailVerified: overrides.isEmailVerified ?? true,
    emailVerifyTokenHash: overrides.emailVerifyTokenHash ?? null,
    emailVerifyExpiresAt: overrides.emailVerifyExpiresAt ?? null,
    googleId: overrides.googleId ?? null,
  });

  return userRepo.save(user);
}

/**
 * Tạo nhanh danh mục test trực tiếp trong PostgreSQL.
 */
export async function createTestCategory(
  dataSource: DataSource,
  overrides: CreateTestCategoryInput,
): Promise<Category> {
  const categoryRepo = dataSource.getRepository(Category);
  const category = categoryRepo.create({
    name: overrides.name,
    slug: overrides.slug,
    isActive: overrides.isActive ?? true,
  });

  return categoryRepo.save(category);
}

/**
 * Tạo nhanh sản phẩm test hợp lệ trực tiếp trong PostgreSQL.
 */
export async function createTestProduct(
  dataSource: DataSource,
  categoryId: string,
  overrides: CreateTestProductInput,
): Promise<Product> {
  const productRepo = dataSource.getRepository(Product);
  const scientificName = overrides.scientificName ?? null;
  const product = productRepo.create({
    categoryId,
    name: overrides.name,
    scientificName,
    description: overrides.description ?? 'Mô tả sản phẩm kiểm thử E2E',
    searchText: overrides.searchText ?? buildProductSearchText(overrides.name, scientificName),
    productType: overrides.productType ?? ProductType.PLANT,
    price: overrides.price,
    stock: overrides.stock,
    isActive: overrides.isActive ?? true,
    size: overrides.size ?? ProductSize.MEDIUM,
    soilType: overrides.soilType ?? SoilType.STANDARD,
    lightRequirement: overrides.lightRequirement ?? LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: overrides.wateringIntervalDays ?? 5,
    careLevel: overrides.careLevel ?? CareLevel.EASY,
    isPetFriendly: overrides.isPetFriendly ?? true,
    toxicityNote: overrides.toxicityNote ?? null,
    careTips: overrides.careTips ?? ['Tưới vừa đủ ẩm'],
    avgRating: overrides.avgRating ?? 0,
    ratingCount: overrides.ratingCount ?? 0,
  });

  return productRepo.save(product);
}
