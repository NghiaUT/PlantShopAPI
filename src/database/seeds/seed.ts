import { constants as fsConstants } from 'node:fs';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import * as bcrypt from 'bcryptjs';
import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildTypeOrmOptions } from '../../config/typeorm.config';
import { Category } from '../../modules/categories/entities/category.entity';
import { OrderItem } from '../../modules/orders/entities/order-item.entity';
import { Order } from '../../modules/orders/entities/order.entity';
import { ProductImage } from '../../modules/products/entities/product-image.entity';
import { Product } from '../../modules/products/entities/product.entity';
import { buildProductSearchText } from '../../modules/products/utils/product-attributes.util';
import {
  PRODUCT_IMAGE_KEY_REGEX,
  PRODUCTS_UPLOAD_SUBDIR,
} from '../../modules/uploads/uploads.constants';
import { User } from '../../modules/users/entities/user.entity';
import { SEED_BCRYPT_ROUNDS } from './seed.constants';
import {
  SEED_ASSETS,
  SEED_CATEGORIES,
  SEED_DELIVERED_ORDERS,
  SEED_PRODUCTS,
  SEED_USERS,
} from './seed.data';

/**
 * CLI Seed Data idempotent (`T-116`, `NFR-015`, `DM-6`).
 *
 * Chạy thủ công: `npm run seed` (sau khi `npm run build`).
 * Chạy tự động trong Docker: `AUTO_SEED=true` trong `docker-entrypoint.sh`.
 */

export interface SeedExecutionSummary {
  copiedAssetsCount: number;
  usersCount: number;
  categoriesCount: number;
  productsCount: number;
  productImagesCount: number;
  ordersCount: number;
}

export interface RunSeedOptions {
  explicitAssetsDir?: string;
  reset?: boolean;
}

/**
 * Xóa sạch toàn bộ dữ liệu các bảng Phase 1 trước khi seed lại (`--reset`).
 */
export async function resetSeedTables(dataSource: DataSource): Promise<void> {
  await dataSource.query(
    'TRUNCATE TABLE order_items, orders, product_images, products, categories, refresh_tokens, users RESTART IDENTITY CASCADE',
  );
}

async function resolveSeedAssetsDir(explicitAssetsDir?: string): Promise<string> {
  if (explicitAssetsDir) {
    return explicitAssetsDir;
  }

  const adjacentAssetsDir = path.resolve(__dirname, 'assets');
  try {
    await fs.access(adjacentAssetsDir, fsConstants.R_OK);
    return adjacentAssetsDir;
  } catch {
    return path.resolve(process.cwd(), 'src', 'database', 'seeds', 'assets');
  }
}

/**
 * Copy toàn bộ ảnh mẫu từ `src/database/seeds/assets/` (hoặc `dist/database/seeds/assets/`)
 * vào `${uploadDir}/products/<uuid>.<ext>` theo kiểu idempotent (`T-116`, `DM-6`).
 */
export async function copySeedAssets(
  uploadDir: string,
  explicitAssetsDir?: string,
): Promise<number> {
  const productsUploadDir = path.resolve(uploadDir, PRODUCTS_UPLOAD_SUBDIR);
  await fs.mkdir(productsUploadDir, { recursive: true });

  const assetsDir = await resolveSeedAssetsDir(explicitAssetsDir);

  for (const asset of SEED_ASSETS) {
    if (!PRODUCT_IMAGE_KEY_REGEX.test(asset.targetKey)) {
      throw new Error(`Invalid seed asset targetKey: ${asset.targetKey}`);
    }

    const sourcePath = path.join(assetsDir, asset.sourceFileName);
    const targetPath = path.resolve(uploadDir, asset.targetKey);
    await fs.copyFile(sourcePath, targetPath);
  }

  return SEED_ASSETS.length;
}

/**
 * Upsert danh sách tài khoản mẫu (`1 ADMIN`, `2 CUSTOMER`) theo `email` (`T-116`, `DM-6`).
 */
export async function seedUsers(dataSource: DataSource): Promise<Map<string, string>> {
  const userIdByEmail = new Map<string, string>();

  // Hash trước khi mở transaction: chỉ 1 hash cho mỗi mật khẩu mẫu khác nhau,
  // tránh giữ kết nối DB trong lúc chạy bcrypt và tránh hash lặp mỗi lần seed.
  const passwordHashByPlain = new Map<string, string>();
  for (const input of SEED_USERS) {
    if (!passwordHashByPlain.has(input.passwordPlain)) {
      passwordHashByPlain.set(
        input.passwordPlain,
        await bcrypt.hash(input.passwordPlain, SEED_BCRYPT_ROUNDS),
      );
    }
  }

  await dataSource.transaction(async (manager) => {
    const userRepo = manager.getRepository(User);

    for (const input of SEED_USERS) {
      const normalizedEmail = input.email.trim().toLowerCase();
      const existing = await userRepo.findOne({ where: { email: normalizedEmail } });
      const passwordHash = passwordHashByPlain.get(input.passwordPlain);
      if (!passwordHash) {
        throw new Error(`Missing seeded password hash for email: ${normalizedEmail}`);
      }

      if (existing) {
        existing.passwordHash = passwordHash;
        existing.greenPoints = input.greenPoints;
        existing.fullName = input.fullName;
        existing.role = input.role;
        existing.isEmailVerified = input.isEmailVerified;
        const saved = await userRepo.save(existing);
        userIdByEmail.set(normalizedEmail, saved.id);
        continue;
      }

      const created = userRepo.create({
        id: input.id,
        email: normalizedEmail,
        passwordHash,
        fullName: input.fullName,
        role: input.role,
        greenPoints: input.greenPoints,
        isEmailVerified: input.isEmailVerified,
        emailVerifyTokenHash: null,
        emailVerifyExpiresAt: null,
        googleId: null,
      });
      const saved = await userRepo.save(created);
      userIdByEmail.set(normalizedEmail, saved.id);
    }
  });

  return userIdByEmail;
}

/**
 * Upsert danh sách danh mục mẫu (`5` danh mục) theo `slug` (`T-116`, `DM-6`).
 */
export async function seedCategories(dataSource: DataSource): Promise<Map<string, string>> {
  const categoryIdBySlug = new Map<string, string>();

  await dataSource.transaction(async (manager) => {
    const categoryRepo = manager.getRepository(Category);

    for (const input of SEED_CATEGORIES) {
      const existing = await categoryRepo.findOne({ where: { slug: input.slug } });

      if (existing) {
        existing.name = input.name;
        existing.isActive = input.isActive;
        const saved = await categoryRepo.save(existing);
        categoryIdBySlug.set(input.slug, saved.id);
        continue;
      }

      const created = categoryRepo.create({
        id: input.id,
        name: input.name,
        slug: input.slug,
        isActive: input.isActive,
      });
      const saved = await categoryRepo.save(created);
      categoryIdBySlug.set(input.slug, saved.id);
    }
  });

  return categoryIdBySlug;
}

/**
 * Upsert danh sách sản phẩm (`30 PLANT`, `4 POT`, `3 SOIL_FERTILIZER`, `3 MEDICINE`)
 * và `product_images` (`T-116`, `DM-6`).
 */
export async function seedProductsAndImages(
  dataSource: DataSource,
  categoryIdBySlug: Map<string, string>,
): Promise<{ productsCount: number; productImagesCount: number }> {
  let productImagesCount = 0;

  await dataSource.transaction(async (manager) => {
    const productRepo = manager.getRepository(Product);
    const imageRepo = manager.getRepository(ProductImage);

    for (const input of SEED_PRODUCTS) {
      const categoryId = categoryIdBySlug.get(input.categorySlug);
      if (!categoryId) {
        throw new Error(`Missing seeded category for slug: ${input.categorySlug}`);
      }

      const searchText = buildProductSearchText(input.name, input.scientificName);

      const existing = await productRepo.findOne({ where: { id: input.id } });
      if (existing) {
        existing.categoryId = categoryId;
        existing.name = input.name;
        existing.scientificName = input.scientificName;
        existing.description = input.description;
        existing.searchText = searchText;
        existing.productType = input.productType;
        existing.size = input.size;
        existing.soilType = input.soilType;
        existing.lightRequirement = input.lightRequirement;
        existing.wateringIntervalDays = input.wateringIntervalDays;
        existing.careLevel = input.careLevel;
        existing.isPetFriendly = input.isPetFriendly;
        existing.toxicityNote = input.toxicityNote;
        existing.careTips = input.careTips;
        await productRepo.save(existing);
      } else {
        const created = productRepo.create({
          id: input.id,
          categoryId,
          name: input.name,
          scientificName: input.scientificName,
          description: input.description,
          searchText,
          productType: input.productType,
          price: input.price,
          stock: input.stock,
          isActive: input.isActive,
          size: input.size,
          soilType: input.soilType,
          lightRequirement: input.lightRequirement,
          wateringIntervalDays: input.wateringIntervalDays,
          careLevel: input.careLevel,
          isPetFriendly: input.isPetFriendly,
          toxicityNote: input.toxicityNote,
          careTips: input.careTips,
          avgRating: 0,
          ratingCount: 0,
        });
        await productRepo.save(created);
      }

      const existingImagesCount = await imageRepo.count({ where: { productId: input.id } });
      if (existingImagesCount === 0) {
        const images = input.imageKeys.map((key, index) =>
          imageRepo.create({
            productId: input.id,
            key,
            sortOrder: index,
          }),
        );
        await imageRepo.save(images);
        productImagesCount += images.length;
      }
    }
  });

  return {
    productsCount: SEED_PRODUCTS.length,
    productImagesCount,
  };
}

/**
 * Upsert vài đơn hàng `DELIVERED` cho Customer 1 để sẵn sàng test Review (`US-13`) (`T-116`, `DM-6`).
 */
export async function seedDeliveredOrders(
  dataSource: DataSource,
  userIdByEmail: Map<string, string>,
): Promise<number> {
  const productById = new Map(SEED_PRODUCTS.map((product) => [product.id, product]));
  let insertedOrdersCount = 0;

  await dataSource.transaction(async (manager) => {
    const orderRepo = manager.getRepository(Order);
    const orderItemRepo = manager.getRepository(OrderItem);

    for (const input of SEED_DELIVERED_ORDERS) {
      const normalizedEmail = input.customerEmail.trim().toLowerCase();
      const userId = userIdByEmail.get(normalizedEmail);
      if (!userId) {
        throw new Error(`Missing seeded customer for email: ${input.customerEmail}`);
      }

      const existing = await orderRepo.findOne({ where: { id: input.id } });
      if (existing) {
        continue;
      }

      const order = orderRepo.create({
        id: input.id,
        userId,
        orderStatus: input.orderStatus,
        paymentMethod: input.paymentMethod,
        paymentStatus: input.paymentStatus,
        vnpTxnRef: null,
        paymentExpiresAt: null,
        subtotal: input.subtotal,
        shippingFee: input.shippingFee,
        discountAmount: input.discountAmount,
        totalAmount: input.totalAmount,
        usedPoints: input.usedPoints,
        earnedPoints: input.earnedPoints,
        isPointsAwarded: input.isPointsAwarded,
        receiverName: input.recipientName,
        phone: input.recipientPhone,
        address: input.shippingAddress,
        cancelledBy: null,
        cancelReason: null,
      });
      await orderRepo.save(order);

      const items = input.items.map((item) => {
        const product = productById.get(item.productId);
        if (!product) {
          throw new Error(`Missing seeded product for order item: ${item.productId}`);
        }

        return orderItemRepo.create({
          id: item.id,
          orderId: input.id,
          productId: item.productId,
          productName: item.productName,
          productType: product.productType,
          size: product.size,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        });
      });
      await orderItemRepo.save(items);
      insertedOrdersCount += 1;
    }
  });

  return insertedOrdersCount;
}

/**
 * Điều phối toàn bộ quy trình seed idempotent (`T-116`).
 * Truyền `{ reset: true }` (hoặc CLI `--reset`) để xóa sạch dữ liệu cũ trước khi seed.
 */
export async function runSeed(
  dataSource: DataSource,
  uploadDir: string,
  options: RunSeedOptions = {},
): Promise<SeedExecutionSummary> {
  if (options.reset) {
    await resetSeedTables(dataSource);
  }

  const copiedAssetsCount = await copySeedAssets(uploadDir, options.explicitAssetsDir);
  const userIdByEmail = await seedUsers(dataSource);
  const categoryIdBySlug = await seedCategories(dataSource);
  const { productsCount, productImagesCount } = await seedProductsAndImages(
    dataSource,
    categoryIdBySlug,
  );
  const ordersCount = await seedDeliveredOrders(dataSource, userIdByEmail);

  return {
    copiedAssetsCount,
    usersCount: userIdByEmail.size,
    categoriesCount: categoryIdBySlug.size,
    productsCount,
    productImagesCount,
    ordersCount,
  };
}

/**
 * Entrypoint CLI khi chạy trực tiếp `node dist/database/seeds/seed.js [--reset]`.
 */
async function main(): Promise<void> {
  loadEnv();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required to run seed');
  }

  const shouldReset = process.argv.includes('--reset');
  const uploadDir = process.env.UPLOAD_DIR?.trim() || './uploads';
  const dataSource = new DataSource(buildTypeOrmOptions(databaseUrl, process.env.NODE_ENV));

  await dataSource.initialize();
  try {
    if (shouldReset) {
      console.log('Resetting existing database tables before seeding...');
    }
    const summary = await runSeed(dataSource, uploadDir, { reset: shouldReset });
    console.log('Seed completed successfully:', summary);
  } finally {
    await dataSource.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  });
}
