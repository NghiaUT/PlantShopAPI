import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager } from 'typeorm';
import {
  LightRequirement,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../../common/enums/database.enums';
import { slugifyVietnamese } from '../../common/utils/vietnamese-text.util';
import { Category } from '../../modules/categories/entities/category.entity';
import { OrderItem } from '../../modules/orders/entities/order-item.entity';
import { Order } from '../../modules/orders/entities/order.entity';
import { OrderPricingService } from '../../modules/orders/services/order-pricing.service';
import { ProductImage } from '../../modules/products/entities/product-image.entity';
import { Product } from '../../modules/products/entities/product.entity';
import { PRODUCT_IMAGE_KEY_REGEX } from '../../modules/uploads/uploads.constants';
import { User } from '../../modules/users/entities/user.entity';
import { copySeedAssets, runSeed } from './seed';
import { SEED_ACCOUNT_EMAILS, SEED_DEFAULT_PASSWORD } from './seed.constants';
import {
  SEED_ASSETS,
  SEED_CATEGORIES,
  SEED_DELIVERED_ORDERS,
  SEED_PRODUCTS,
  SEED_USERS,
} from './seed.data';

// Tăng ngưỡng để hash password và copy ảnh tránh lỗi trả về quá 5s timeout mặc định
jest.setTimeout(30_000);
describe('Seed Data Idempotent (T-116)', () => {
  describe('seed.data integrity (NFR-015, DM-6)', () => {
    it('nên khai báo đủ 1 ADMIN và 2 CUSTOMER với email duy nhất', () => {
      const admins = SEED_USERS.filter((u) => u.role === UserRole.ADMIN);
      const customers = SEED_USERS.filter((u) => u.role === UserRole.CUSTOMER);
      const emails = new Set(SEED_USERS.map((u) => u.email.trim().toLowerCase()));

      expect(admins).toHaveLength(1);
      expect(customers).toHaveLength(2);
      expect(emails.size).toBe(SEED_USERS.length);
    });

    it('nên khai báo 4-5 danh mục với slug kebab-case không dấu duy nhất', () => {
      expect(SEED_CATEGORIES.length).toBeGreaterThanOrEqual(4);
      expect(SEED_CATEGORIES.length).toBeLessThanOrEqual(5);

      const slugs = new Set<string>();
      for (const category of SEED_CATEGORIES) {
        expect(category.slug).toBe(slugifyVietnamese(category.name));
        slugs.add(category.slug);
      }
      expect(slugs.size).toBe(SEED_CATEGORIES.length);
    });

    it('nên khai báo 20-30 sản phẩm PLANT phủ đủ tổ hợp lightRequirement, wateringIntervalDays, isPetFriendly và toxicityNote (US-10)', () => {
      const plants = SEED_PRODUCTS.filter((p) => p.productType === ProductType.PLANT);
      expect(plants.length).toBeGreaterThanOrEqual(20);
      expect(plants.length).toBeLessThanOrEqual(30);

      const lightSet = new Set(plants.map((p) => p.lightRequirement));
      expect(lightSet.has(LightRequirement.LOW_LIGHT)).toBe(true);
      expect(lightSet.has(LightRequirement.MEDIUM_LIGHT)).toBe(true);
      expect(lightSet.has(LightRequirement.BRIGHT_LIGHT)).toBe(true);

      expect(plants.some((p) => p.isPetFriendly === true)).toBe(true);
      expect(plants.some((p) => p.isPetFriendly === false && Boolean(p.toxicityNote))).toBe(true);

      const wateringDays = plants.map((p) => p.wateringIntervalDays ?? 0);
      expect(Math.min(...wateringDays)).toBeLessThanOrEqual(3);
      expect(Math.max(...wateringDays)).toBeGreaterThanOrEqual(10);
    });

    it('nên khai báo 6-10 sản phẩm POT và SOIL_FERTILIZER phủ đủ size và soilType có stock > 0 (US-12)', () => {
      const pots = SEED_PRODUCTS.filter((p) => p.productType === ProductType.POT);
      const soils = SEED_PRODUCTS.filter((p) => p.productType === ProductType.SOIL_FERTILIZER);
      const totalAccessories = pots.length + soils.length;

      expect(totalAccessories).toBeGreaterThanOrEqual(6);
      expect(totalAccessories).toBeLessThanOrEqual(10);

      const potSizes = new Set(pots.map((p) => p.size));
      expect(potSizes.has(ProductSize.SMALL)).toBe(true);
      expect(potSizes.has(ProductSize.MEDIUM)).toBe(true);
      expect(potSizes.has(ProductSize.LARGE)).toBe(true);
      expect(pots.every((p) => p.stock > 0)).toBe(true);

      const soilTypes = new Set(soils.map((s) => s.soilType));
      expect(soilTypes.has(SoilType.STANDARD)).toBe(true);
      expect(soilTypes.has(SoilType.WELL_DRAINING)).toBe(true);
      expect(soilTypes.has(SoilType.MOISTURE_RETAINING)).toBe(true);
      expect(soils.every((s) => s.stock > 0)).toBe(true);
    });

    it('nên đảm bảo mọi targetKey trong SEED_ASSETS khớp PRODUCT_IMAGE_KEY_REGEX và file nguồn tồn tại', async () => {
      const assetsDir = path.resolve(__dirname, 'assets');
      const targetKeys = new Set<string>();

      for (const asset of SEED_ASSETS) {
        expect(PRODUCT_IMAGE_KEY_REGEX.test(asset.targetKey)).toBe(true);
        targetKeys.add(asset.targetKey);
        await expect(
          fs.access(path.join(assetsDir, asset.sourceFileName)),
        ).resolves.toBeUndefined();
      }

      expect(targetKeys.size).toBe(SEED_ASSETS.length);
    });

    it('nên khai báo ít nhất 2 đơn DELIVERED/PAID thuộc Customer 1 với tổng tiền khớp BR-002, BR-003 (US-13)', () => {
      const pricingService = new OrderPricingService();
      const productById = new Map(SEED_PRODUCTS.map((p) => [p.id, p]));

      expect(SEED_DELIVERED_ORDERS.length).toBeGreaterThanOrEqual(2);

      for (const order of SEED_DELIVERED_ORDERS) {
        expect(order.customerEmail).toBe(SEED_ACCOUNT_EMAILS.CUSTOMER_1);
        expect(order.orderStatus).toBe(OrderStatus.DELIVERED);
        expect(order.paymentMethod).toBe(PaymentMethod.COD);
        expect(order.paymentStatus).toBe(PaymentStatus.PAID);

        const priced = pricingService.calculate({
          items: order.items.map((item) => {
            const product = productById.get(item.productId);
            expect(product).toBeDefined();
            return {
              unitPrice: item.unitPrice,
              quantity: item.quantity,
              productType: product!.productType,
              size: product!.size,
            };
          }),
          usedPoints: order.usedPoints,
        });

        expect(order.subtotal).toBe(priced.subtotal);
        expect(order.shippingFee).toBe(priced.shippingFee);
        expect(order.discountAmount).toBe(priced.discountAmount);
        expect(order.totalAmount).toBe(priced.totalAmount);
        expect(order.earnedPoints).toBe(priced.earnedPoints);
      }

      const customer1 = SEED_USERS.find((u) => u.email === SEED_ACCOUNT_EMAILS.CUSTOMER_1);
      const totalAwardedPoints = SEED_DELIVERED_ORDERS.filter(
        (order) => order.customerEmail === SEED_ACCOUNT_EMAILS.CUSTOMER_1 && order.isPointsAwarded,
      ).reduce((sum, order) => sum + order.earnedPoints, 0);
      expect(customer1?.greenPoints).toBe(totalAwardedPoints);
    });
  });

  describe('copySeedAssets', () => {
    let tempUploadDir: string;

    beforeEach(async () => {
      tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'plantshop-seed-test-'));
    });

    afterEach(async () => {
      await fs.rm(tempUploadDir, { recursive: true, force: true });
    });

    it('nên tạo thư mục ${UPLOAD_DIR}/products và copy ảnh mẫu thành công', async () => {
      const count = await copySeedAssets(tempUploadDir);

      expect(count).toBe(SEED_ASSETS.length);
      const firstTarget = path.resolve(tempUploadDir, SEED_ASSETS[0].targetKey);
      const stat = await fs.stat(firstTarget);
      expect(stat.size).toBeGreaterThan(0);
    });

    it('nên chạy lặp lại nhiều lần mà không lỗi (idempotent)', async () => {
      const firstRun = await copySeedAssets(tempUploadDir);
      const secondRun = await copySeedAssets(tempUploadDir);

      expect(firstRun).toBe(SEED_ASSETS.length);
      expect(secondRun).toBe(SEED_ASSETS.length);
    });
  });

  describe('runSeed (idempotency)', () => {
    let tempUploadDir: string;

    beforeEach(async () => {
      tempUploadDir = await fs.mkdtemp(path.join(os.tmpdir(), 'plantshop-seed-run-'));
    });

    afterEach(async () => {
      await fs.rm(tempUploadDir, { recursive: true, force: true });
    });

    function createInMemoryDataSource(): {
      dataSource: DataSource;
      stores: {
        users: Map<string, User>;
        categories: Map<string, Category>;
        products: Map<string, Product>;
        productImages: ProductImage[];
        orders: Map<string, Order>;
        orderItems: Map<string, OrderItem>;
      };
      query: jest.Mock;
    } {
      const stores = {
        users: new Map<string, User>(),
        categories: new Map<string, Category>(),
        products: new Map<string, Product>(),
        productImages: [] as ProductImage[],
        orders: new Map<string, Order>(),
        orderItems: new Map<string, OrderItem>(),
      };

      const repos = new Map<unknown, unknown>([
        [
          User,
          {
            findOne: ({ where }: { where: { email: string } }) =>
              Promise.resolve(
                Array.from(stores.users.values()).find((u) => u.email === where.email) ?? null,
              ),
            create: (data: Partial<User>) => ({ ...data }) as User,
            save: (entity: User) => {
              stores.users.set(entity.id, entity);
              return Promise.resolve(entity);
            },
          },
        ],
        [
          Category,
          {
            findOne: ({ where }: { where: { slug: string } }) =>
              Promise.resolve(
                Array.from(stores.categories.values()).find((c) => c.slug === where.slug) ?? null,
              ),
            create: (data: Partial<Category>) => ({ ...data }) as Category,
            save: (entity: Category) => {
              stores.categories.set(entity.id, entity);
              return Promise.resolve(entity);
            },
          },
        ],
        [
          Product,
          {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(stores.products.get(where.id) ?? null),
            create: (data: Partial<Product>) => ({ ...data }) as Product,
            save: (entity: Product) => {
              stores.products.set(entity.id, entity);
              return Promise.resolve(entity);
            },
          },
        ],
        [
          ProductImage,
          {
            count: ({ where }: { where: { productId: string } }) =>
              Promise.resolve(
                stores.productImages.filter((img) => img.productId === where.productId).length,
              ),
            delete: ({ productId }: { productId: string }) => {
              stores.productImages = stores.productImages.filter(
                (img) => img.productId !== productId,
              );
              return Promise.resolve({ affected: 1 });
            },
            create: (data: Partial<ProductImage>) => ({ ...data }) as ProductImage,
            save: (entities: ProductImage[]) => {
              stores.productImages.push(...entities);
              return Promise.resolve(entities);
            },
          },
        ],
        [
          Order,
          {
            findOne: ({ where }: { where: { id: string } }) =>
              Promise.resolve(stores.orders.get(where.id) ?? null),
            create: (data: Partial<Order>) => ({ ...data }) as Order,
            save: (entity: Order) => {
              stores.orders.set(entity.id, entity);
              return Promise.resolve(entity);
            },
          },
        ],
        [
          OrderItem,
          {
            create: (data: Partial<OrderItem>) => ({ ...data }) as OrderItem,
            save: (entities: OrderItem[]) => {
              for (const item of entities) {
                stores.orderItems.set(item.id, item);
              }
              return Promise.resolve(entities);
            },
          },
        ],
      ]);

      const query = jest.fn().mockImplementation(() => {
        stores.users.clear();
        stores.categories.clear();
        stores.products.clear();
        stores.productImages = [];
        stores.orders.clear();
        stores.orderItems.clear();
        return Promise.resolve([]);
      });
      const getRepository = (entity: unknown): unknown => repos.get(entity);
      const mockManager = { getRepository } as unknown as EntityManager;
      const dataSource = {
        query,
        getRepository,
        transaction: async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
          cb(mockManager),
      } as unknown as DataSource;

      return { dataSource, stores, query };
    }

    it('nên upsert users, categories, products, product_images và orders theo thứ tự chuẩn', async () => {
      const { dataSource, stores } = createInMemoryDataSource();

      const summary = await runSeed(dataSource, tempUploadDir);

      expect(summary).toEqual({
        copiedAssetsCount: SEED_ASSETS.length,
        usersCount: SEED_USERS.length,
        categoriesCount: SEED_CATEGORIES.length,
        productsCount: SEED_PRODUCTS.length,
        productImagesCount: SEED_ASSETS.length,
        ordersCount: SEED_DELIVERED_ORDERS.length,
      });
      expect(stores.users.size).toBe(SEED_USERS.length);
      expect(stores.categories.size).toBe(SEED_CATEGORIES.length);
      expect(stores.products.size).toBe(SEED_PRODUCTS.length);
      expect(stores.productImages.length).toBe(SEED_ASSETS.length);
      expect(stores.orders.size).toBe(SEED_DELIVERED_ORDERS.length);
    });

    it('nên giữ nguyên số lượng bản ghi khi chạy lặp lại lần 2 (test-plan.md)', async () => {
      const { dataSource, stores } = createInMemoryDataSource();

      await runSeed(dataSource, tempUploadDir);
      const firstCounts = {
        users: stores.users.size,
        categories: stores.categories.size,
        products: stores.products.size,
        productImages: stores.productImages.length,
        orders: stores.orders.size,
        orderItems: stores.orderItems.size,
      };

      const secondSummary = await runSeed(dataSource, tempUploadDir);
      const secondCounts = {
        users: stores.users.size,
        categories: stores.categories.size,
        products: stores.products.size,
        productImages: stores.productImages.length,
        orders: stores.orders.size,
        orderItems: stores.orderItems.size,
      };

      expect(secondSummary.ordersCount).toBe(0);
      expect(secondSummary.productImagesCount).toBe(0);
      expect(secondCounts).toEqual(firstCounts);
    });

    it('nên giữ nguyên greenPoints, passwordHash, danh mục và sản phẩm đã tồn tại khi chạy lại seed (insert-if-missing)', async () => {
      const { dataSource, stores } = createInMemoryDataSource();
      const customer1Input = SEED_USERS.find((u) => u.email === SEED_ACCOUNT_EMAILS.CUSTOMER_1)!;
      const customPasswordHash = await bcrypt.hash('DifferentPass@999', 4);

      await runSeed(dataSource, tempUploadDir);

      const existingUser = stores.users.get(customer1Input.id)!;
      existingUser.greenPoints = 120;
      existingUser.passwordHash = customPasswordHash;
      existingUser.fullName = 'Custom Name';
      existingUser.isEmailVerified = false;

      const existingCategory = stores.categories.get(SEED_CATEGORIES[0].id)!;
      existingCategory.name = 'Danh mục đã sửa';
      existingCategory.isActive = false;

      const existingProduct = stores.products.get(SEED_PRODUCTS[0].id)!;
      existingProduct.name = 'Tên sản phẩm đã sửa';

      await runSeed(dataSource, tempUploadDir);

      const preservedUser = stores.users.get(customer1Input.id)!;
      expect(preservedUser.greenPoints).toBe(120);
      expect(preservedUser.passwordHash).toBe(customPasswordHash);
      expect(preservedUser.fullName).toBe('Custom Name');
      expect(preservedUser.isEmailVerified).toBe(false);

      const preservedCategory = stores.categories.get(SEED_CATEGORIES[0].id)!;
      expect(preservedCategory.name).toBe('Danh mục đã sửa');
      expect(preservedCategory.isActive).toBe(false);

      const preservedProduct = stores.products.get(SEED_PRODUCTS[0].id)!;
      expect(preservedProduct.name).toBe('Tên sản phẩm đã sửa');

      // Khi truyền reset: true mới truncate và seed lại giá trị gốc
      await runSeed(dataSource, tempUploadDir, { reset: true });
      const resetUser = stores.users.get(customer1Input.id)!;
      expect(resetUser.greenPoints).toBe(63);
      await expect(bcrypt.compare(SEED_DEFAULT_PASSWORD, resetUser.passwordHash!)).resolves.toBe(
        true,
      );
    });

    it('nên giữ nguyên stock, price và ảnh Admin đã chỉnh sửa khi chạy lại seed (T-4)', async () => {
      const { dataSource, stores } = createInMemoryDataSource();

      await runSeed(dataSource, tempUploadDir);

      const targetProduct = stores.products.get(SEED_PRODUCTS[0].id)!;
      targetProduct.stock = 99;
      targetProduct.price = 999_000;
      stores.productImages.push({
        id: 'custom-image-id',
        productId: targetProduct.id,
        key: 'products/custom-admin-upload.jpg',
        sortOrder: 99,
      } as ProductImage);
      const imageCountBeforeRerun = stores.productImages.filter(
        (img) => img.productId === targetProduct.id,
      ).length;

      await runSeed(dataSource, tempUploadDir);

      const afterRerun = stores.products.get(targetProduct.id)!;
      const imagesAfterRerun = stores.productImages.filter(
        (img) => img.productId === targetProduct.id,
      );
      expect(afterRerun.stock).toBe(99);
      expect(afterRerun.price).toBe(999_000);
      expect(imagesAfterRerun).toHaveLength(imageCountBeforeRerun);
      expect(imagesAfterRerun.some((img) => img.key === 'products/custom-admin-upload.jpg')).toBe(
        true,
      );
    });

    it('nên gọi TRUNCATE CASCADE trước khi seed khi truyền reset: true', async () => {
      const { dataSource, query } = createInMemoryDataSource();

      await runSeed(dataSource, tempUploadDir, { reset: true });

      expect(query).toHaveBeenCalledTimes(1);
      expect(query).toHaveBeenCalledWith(expect.stringContaining('TRUNCATE TABLE'));
    });

    it('không gọi TRUNCATE khi không truyền reset', async () => {
      const { dataSource, query } = createInMemoryDataSource();

      await runSeed(dataSource, tempUploadDir);

      expect(query).not.toHaveBeenCalled();
    });
  });
});
