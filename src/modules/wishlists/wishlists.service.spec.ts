import 'reflect-metadata';
import { HttpStatus, RequestMethod } from '@nestjs/common';
import {
  GUARDS_METADATA,
  HTTP_CODE_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { getMetadataArgsStorage, QueryFailedError, type Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { type Category } from '../categories/entities/category.entity';
import { type PublicProductListItemResponseDto } from '../products/dto/product-response.dto';
import { Product } from '../products/entities/product.entity';
import { type ProductsService } from '../products/products.service';
import { User } from '../users/entities/user.entity';
import { Wishlist } from './entities/wishlist.entity';
import { WishlistsController } from './wishlists.controller';
import { WishlistsService } from './wishlists.service';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const OTHER_USER_ID = '10000000-0000-4000-8000-000000000002';
const CATEGORY_ID = '20000000-0000-4000-8000-000000000001';
const PRODUCT_ID_1 = '30000000-0000-4000-8000-000000000001';
const PRODUCT_ID_2 = '30000000-0000-4000-8000-000000000002';
const WISHLIST_ID_1 = '80000000-0000-4000-8000-000000000001';
const WISHLIST_ID_2 = '80000000-0000-4000-8000-000000000002';

const CREATED_AT_1 = new Date('2026-12-16T03:00:00.000Z');
const CREATED_AT_2 = new Date('2026-12-16T02:00:00.000Z');

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

function createPgError(code: string, message = `PG error ${code}`): QueryFailedError {
  return new QueryFailedError(
    'INSERT INTO "wishlists" ...',
    [],
    Object.assign(new Error(message), { code }),
  );
}

function createMockCategory(overrides: Partial<Category> = {}): Category {
  return {
    id: CATEGORY_ID,
    name: 'Cây nội thất',
    slug: 'cay-noi-that',
    description: null,
    isActive: true,
    createdAt: CREATED_AT_1,
    updatedAt: CREATED_AT_1,
    ...overrides,
  } as Category;
}

function createMockProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: PRODUCT_ID_1,
    categoryId: CATEGORY_ID,
    category: createMockCategory(),
    name: 'Cây Trầu Bà Lá Xẻ Monstera',
    scientificName: 'Monstera deliciosa',
    description: 'Cây nội thất lá xẻ độc đáo.',
    searchText: 'cay trau ba la xe monstera monstera deliciosa',
    productType: ProductType.PLANT,
    price: 250_000,
    stock: 10,
    isActive: true,
    size: ProductSize.MEDIUM,
    soilType: SoilType.WELL_DRAINING,
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: 5,
    careLevel: CareLevel.EASY,
    isPetFriendly: false,
    toxicityNote: 'Nhựa cây có thể gây kích ứng nhẹ.',
    careTips: ['Lau bụi lá định kỳ'],
    avgRating: 4.5,
    ratingCount: 12,
    images: [],
    createdAt: CREATED_AT_1,
    updatedAt: CREATED_AT_1,
    ...overrides,
  };
}

function createMockPublicProductDto(
  product: Product,
  overrides: Partial<PublicProductListItemResponseDto> = {},
): PublicProductListItemResponseDto {
  return {
    id: product.id,
    categoryId: product.categoryId,
    name: product.name,
    scientificName: product.scientificName,
    productType: product.productType,
    price: product.price,
    stock: product.stock,
    size: product.size,
    soilType: product.soilType,
    lightRequirement: product.lightRequirement,
    careLevel: product.careLevel,
    isPetFriendly: product.isPetFriendly,
    avgRating: product.avgRating,
    ratingCount: product.ratingCount,
    thumbnailUrl: `http://localhost:3000/uploads/products/${product.id}.jpg`,
    createdAt: product.createdAt,
    ...overrides,
  };
}

function createMockWishlist(overrides: Partial<Wishlist> = {}): Wishlist {
  const product = overrides.product ?? createMockProduct();
  return {
    id: WISHLIST_ID_1,
    userId: USER_ID,
    productId: product.id,
    product,
    createdAt: CREATED_AT_1,
    updatedAt: CREATED_AT_1,
    ...overrides,
  } as Wishlist;
}

interface HarnessOptions {
  wishlistListResult?: [Wishlist[], number];
  dbProduct?: Product | null;
  insertResult?: { identifiers: unknown[]; generatedMaps: unknown[]; raw: unknown[] };
  insertError?: unknown;
  deleteAffected?: number;
}

interface MockProductQueryBuilder {
  innerJoin: jest.Mock<MockProductQueryBuilder, [string, string?]>;
  where: jest.Mock<MockProductQueryBuilder, [string, Record<string, unknown>?]>;
  andWhere: jest.Mock<MockProductQueryBuilder, [string, Record<string, unknown>?]>;
  getExists: jest.Mock<Promise<boolean>, []>;
}

function createServiceHarness(options: HarnessOptions = {}) {
  const wishlistQb = {
    innerJoin: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue(options.wishlistListResult ?? [[], 0]),
  };

  const wishlistInsertExecute = options.insertError
    ? jest.fn().mockRejectedValue(options.insertError)
    : jest.fn().mockResolvedValue(
        options.insertResult ?? {
          identifiers: [{ id: WISHLIST_ID_1 }],
          generatedMaps: [],
          raw: [],
        },
      );

  const wishlistInsertQb = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: wishlistInsertExecute,
  };

  const productPredicates: string[] = [];
  let joinedCategory = false;

  const productQb: MockProductQueryBuilder = {
    innerJoin: jest.fn((relation: string, _alias?: string) => {
      if (relation === 'product.category') {
        joinedCategory = true;
      }
      return productQb;
    }),
    where: jest.fn((clause: string, _params?: Record<string, unknown>) => {
      productPredicates.push(clause);
      return productQb;
    }),
    andWhere: jest.fn((clause: string, _params?: Record<string, unknown>) => {
      productPredicates.push(clause);
      return productQb;
    }),
    getExists: jest.fn(() => {
      const candidate = options.dbProduct ?? null;
      if (!candidate) {
        return Promise.resolve(false);
      }
      const checksProductActive = productPredicates.some((clause) =>
        clause.includes('product.isActive'),
      );
      const checksCategoryActive = productPredicates.some((clause) =>
        clause.includes('category.isActive'),
      );
      if (checksProductActive && !candidate.isActive) {
        return Promise.resolve(false);
      }
      if (joinedCategory && checksCategoryActive && !candidate.category?.isActive) {
        return Promise.resolve(false);
      }
      return Promise.resolve(true);
    }),
  };

  const wishlistDelete = jest.fn().mockResolvedValue({
    affected: options.deleteAffected ?? 1,
  });

  const wishlistRepository = {
    createQueryBuilder: jest.fn((alias?: string) => (alias ? wishlistQb : wishlistInsertQb)),
    delete: wishlistDelete,
  } as unknown as Repository<Wishlist>;

  const productCreateQueryBuilder = jest.fn().mockReturnValue(productQb);
  const productRepository = {
    createQueryBuilder: productCreateQueryBuilder,
  } as unknown as Repository<Product>;

  const toPublicListItemDto = jest.fn((product: Product, _thumbnailKey?: string) =>
    createMockPublicProductDto(product),
  );
  const fetchPrimaryThumbnailMap = jest.fn().mockResolvedValue(new Map<string, string>());
  const productsService = {
    toPublicListItemDto,
    fetchPrimaryThumbnailMap,
  } as unknown as ProductsService;

  const service = new WishlistsService(wishlistRepository, productRepository, productsService);

  return {
    service,
    wishlistQb,
    wishlistInsertQb,
    wishlistInsertExecute,
    productQb,
    wishlistDelete,
    toPublicListItemDto,
    fetchPrimaryThumbnailMap,
    productCreateQueryBuilder,
  };
}

describe('WishlistsModule (T-204)', () => {
  describe('Wishlist Entity Metadata', () => {
    it('ánh xạ bảng wishlists với composite unique uq_wishlists_user_product (userId, productId) và index idx_wishlists_product_id (data-model §4.2)', () => {
      const storage = getMetadataArgsStorage();

      const table = storage.tables.find((t) => t.target === Wishlist);
      expect(table?.name).toBe('wishlists');

      const unique = storage.uniques.find(
        (u) => u.target === Wishlist && u.name === 'uq_wishlists_user_product',
      );
      expect(unique).toBeDefined();
      expect(unique?.columns).toEqual(['userId', 'productId']);

      const index = storage.indices.find(
        (i) => i.target === Wishlist && i.name === 'idx_wishlists_product_id',
      );
      expect(index).toBeDefined();
      expect(index?.columns).toEqual(['productId']);
    });

    it('khai báo đầy đủ cột uuid/timestamptz và quan hệ ManyToOne tới User, Product với onDelete CASCADE (data-model §4.2)', () => {
      const storage = getMetadataArgsStorage();

      const columns = storage.columns.filter((c) => c.target === Wishlist);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('id')?.mode).toBe('regular');
      expect(columnMap.get('userId')?.options.type).toBe('uuid');
      expect(columnMap.get('productId')?.options.type).toBe('uuid');
      expect(columnMap.get('createdAt')?.mode).toBe('createDate');
      expect(columnMap.get('createdAt')?.options.type).toBe('timestamptz');
      expect(columnMap.get('updatedAt')?.mode).toBe('updateDate');
      expect(columnMap.get('updatedAt')?.options.type).toBe('timestamptz');

      const relations = storage.relations.filter((r) => r.target === Wishlist);
      const relationMap = new Map(relations.map((r) => [r.propertyName, r]));

      const userRel = relationMap.get('user');
      expect(userRel?.relationType).toBe('many-to-one');
      expect(userRel?.options.onDelete).toBe('CASCADE');
      expect((userRel?.type as () => unknown)()).toBe(User);

      const productRel = relationMap.get('product');
      expect(productRel?.relationType).toBe('many-to-one');
      expect(productRel?.options.onDelete).toBe('CASCADE');
      expect((productRel?.type as () => unknown)()).toBe(Product);

      const joinColumns = storage.joinColumns.filter((jc) => jc.target === Wishlist);
      const joinColumnMap = new Map(joinColumns.map((jc) => [jc.propertyName, jc]));
      expect(joinColumnMap.get('user')?.name).toBe('user_id');
      expect(joinColumnMap.get('product')?.name).toBe('product_id');
    });
  });

  describe('WishlistsService.findAllByUser (GET /api/v1/wishlists)', () => {
    it('trả về danh sách wishlist phân trang theo userId hiện tại kèm meta và product ánh xạ qua ProductsService.toPublicListItemDto (FR-027)', async () => {
      const product1 = createMockProduct({ id: PRODUCT_ID_1, name: 'Cây Monstera' });
      const product2 = createMockProduct({ id: PRODUCT_ID_2, name: 'Cây Bàng Singapore' });
      const wishlist1 = createMockWishlist({
        id: WISHLIST_ID_1,
        productId: PRODUCT_ID_1,
        product: product1,
        createdAt: CREATED_AT_1,
      });
      const wishlist2 = createMockWishlist({
        id: WISHLIST_ID_2,
        productId: PRODUCT_ID_2,
        product: product2,
        createdAt: CREATED_AT_2,
      });

      const { service, wishlistQb, toPublicListItemDto, fetchPrimaryThumbnailMap } =
        createServiceHarness({
          wishlistListResult: [[wishlist1, wishlist2], 5],
        });
      fetchPrimaryThumbnailMap.mockResolvedValueOnce(
        new Map<string, string>([
          [PRODUCT_ID_1, 'products/thumb-1.jpg'],
          [PRODUCT_ID_2, 'products/thumb-2.jpg'],
        ]),
      );

      const query = plainToInstance(PaginationQueryDto, { page: 2, limit: 2 });
      const result = await service.findAllByUser(USER_ID, query);

      expect(wishlistQb.where).toHaveBeenCalledWith('wishlist.userId = :userId', {
        userId: USER_ID,
      });
      expect(wishlistQb.skip).toHaveBeenCalledWith(2);
      expect(wishlistQb.take).toHaveBeenCalledWith(2);
      expect(fetchPrimaryThumbnailMap).toHaveBeenCalledWith([PRODUCT_ID_1, PRODUCT_ID_2]);
      expect(toPublicListItemDto).toHaveBeenCalledTimes(2);
      expect(toPublicListItemDto).toHaveBeenNthCalledWith(1, product1, 'products/thumb-1.jpg');
      expect(toPublicListItemDto).toHaveBeenNthCalledWith(2, product2, 'products/thumb-2.jpg');

      expect(result).toEqual({
        data: [
          {
            id: WISHLIST_ID_1,
            productId: PRODUCT_ID_1,
            isAvailable: true,
            product: createMockPublicProductDto(product1),
            createdAt: CREATED_AT_1,
          },
          {
            id: WISHLIST_ID_2,
            productId: PRODUCT_ID_2,
            isAvailable: true,
            product: createMockPublicProductDto(product2),
            createdAt: CREATED_AT_2,
          },
        ],
        meta: {
          page: 2,
          limit: 2,
          totalItems: 5,
          totalPages: 3,
        },
      });
    });

    it('đặt isAvailable = true khi cả product.isActive = true và category.isActive = true (BR-001, BR-015)', async () => {
      const availableProduct = createMockProduct({
        isActive: true,
        category: createMockCategory({ isActive: true }),
      });
      const wishlist = createMockWishlist({ product: availableProduct });
      const { service } = createServiceHarness({
        wishlistListResult: [[wishlist], 1],
      });

      const result = await service.findAllByUser(USER_ID, plainToInstance(PaginationQueryDto, {}));

      expect(result.data).toHaveLength(1);
      expect(result.data[0].isAvailable).toBe(true);
    });

    it('vẫn trả về sản phẩm có product.isActive = false kèm isAvailable = false để user tự xóa (BR-001 ngoại lệ, BR-015)', async () => {
      const hiddenProduct = createMockProduct({
        isActive: false,
        category: createMockCategory({ isActive: true }),
      });
      const wishlist = createMockWishlist({ product: hiddenProduct });
      const { service, wishlistQb } = createServiceHarness({
        wishlistListResult: [[wishlist], 1],
      });

      const result = await service.findAllByUser(USER_ID, plainToInstance(PaginationQueryDto, {}));

      expect(wishlistQb.andWhere).not.toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
      expect(result.data[0].productId).toBe(PRODUCT_ID_1);
      expect(result.data[0].isAvailable).toBe(false);
    });

    it.each([
      {
        name: 'category.isActive = false (dù product.isActive = true)',
        product: createMockProduct({
          isActive: true,
          category: createMockCategory({ isActive: false }),
        }),
      },
      {
        name: 'cả product.isActive = false và category.isActive = false',
        product: createMockProduct({
          isActive: false,
          category: createMockCategory({ isActive: false }),
        }),
      },
      {
        name: 'thiếu category relation (undefined)',
        product: createMockProduct({
          isActive: true,
          category: undefined as unknown as Category,
        }),
      },
    ])(
      'vẫn trả về sản phẩm khi $name kèm isAvailable = false (BR-001 ngoại lệ, BR-015)',
      async ({ product }) => {
        const wishlist = createMockWishlist({ product });
        const { service } = createServiceHarness({
          wishlistListResult: [[wishlist], 1],
        });

        const result = await service.findAllByUser(
          USER_ID,
          plainToInstance(PaginationQueryDto, {}),
        );

        expect(result.data).toHaveLength(1);
        expect(result.data[0].isAvailable).toBe(false);
      },
    );

    it('trả về danh sách rỗng và meta (totalItems = 0, totalPages = 0) khi user chưa lưu sản phẩm nào', async () => {
      const { service, toPublicListItemDto } = createServiceHarness({
        wishlistListResult: [[], 0],
      });

      const result = await service.findAllByUser(USER_ID, plainToInstance(PaginationQueryDto, {}));

      expect(toPublicListItemDto).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: [],
        meta: {
          page: 1,
          limit: 20,
          totalItems: 0,
          totalPages: 0,
        },
      });
    });

    it('join product/category/images, sắp xếp wishlist.createdAt DESC và KHÔNG thêm addOrderBy image.sortOrder trên query có take()', async () => {
      const { service, wishlistQb } = createServiceHarness({
        wishlistListResult: [[], 0],
      });

      await service.findAllByUser(
        USER_ID,
        plainToInstance(PaginationQueryDto, { page: 1, limit: 10 }),
      );

      expect(wishlistQb.innerJoin).toHaveBeenCalledWith('wishlist.product', 'product');
      expect(wishlistQb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(wishlistQb.select).toHaveBeenCalledWith(
        expect.arrayContaining(['wishlist.id', 'product.id', 'category.isActive']),
      );
      expect(wishlistQb.orderBy).toHaveBeenCalledWith('wishlist.createdAt', 'DESC');
      expect(wishlistQb.addOrderBy).toHaveBeenCalledWith('wishlist.id', 'DESC');

      const orderColumns = [
        ...wishlistQb.orderBy.mock.calls.map((call: unknown[]) => String(call[0])),
        ...wishlistQb.addOrderBy.mock.calls.map((call: unknown[]) => String(call[0])),
      ];
      expect(orderColumns.some((col) => col.includes('sortOrder'))).toBe(false);
    });
  });

  describe('WishlistsService.add (POST /api/v1/wishlists/:productId)', () => {
    it('thêm sản phẩm khả dụng vào wishlist bằng insert().orIgnore() và trả về { added: true, productId } (FR-027, BR-015)', async () => {
      const availableProduct = createMockProduct({
        id: PRODUCT_ID_1,
        isActive: true,
        category: createMockCategory({ isActive: true }),
      });
      const { service, productQb, wishlistInsertQb, wishlistInsertExecute } = createServiceHarness({
        dbProduct: availableProduct,
      });

      const result = await service.add(USER_ID, PRODUCT_ID_1);

      expect(productQb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(productQb.where).toHaveBeenCalledWith('product.id = :productId', {
        productId: PRODUCT_ID_1,
      });
      expect(productQb.andWhere).toHaveBeenCalledWith('product.isActive = true');
      expect(productQb.andWhere).toHaveBeenCalledWith('category.isActive = true');
      expect(productQb.getExists).toHaveBeenCalledTimes(1);
      expect(wishlistInsertQb.insert).toHaveBeenCalledTimes(1);
      expect(wishlistInsertQb.into).toHaveBeenCalledWith(Wishlist);
      expect(wishlistInsertQb.values).toHaveBeenCalledWith({
        userId: USER_ID,
        productId: PRODUCT_ID_1,
      });
      expect(wishlistInsertQb.orIgnore).toHaveBeenCalledTimes(1);
      expect(wishlistInsertExecute).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ added: true, productId: PRODUCT_ID_1 });
    });

    it('idempotent khi thêm trùng sản phẩm đã có trong wishlist (ON CONFLICT DO NOTHING qua orIgnore) và vẫn trả { added: true, productId } (BR-015, NFR-013)', async () => {
      const availableProduct = createMockProduct({
        id: PRODUCT_ID_1,
        isActive: true,
        category: createMockCategory({ isActive: true }),
      });
      const { service, wishlistInsertQb, wishlistInsertExecute } = createServiceHarness({
        dbProduct: availableProduct,
        insertResult: { identifiers: [], generatedMaps: [], raw: [] },
      });

      const result = await service.add(USER_ID, PRODUCT_ID_1);

      expect(wishlistInsertQb.orIgnore).toHaveBeenCalledTimes(1);
      expect(wishlistInsertExecute).toHaveBeenCalledTimes(1);
      expect(result).toEqual({ added: true, productId: PRODUCT_ID_1 });
    });

    it.each([
      {
        name: 'sản phẩm không tồn tại',
        dbProduct: null,
      },
      {
        name: 'product.isActive = false',
        dbProduct: createMockProduct({
          id: PRODUCT_ID_1,
          isActive: false,
          category: createMockCategory({ isActive: true }),
        }),
      },
      {
        name: 'category.isActive = false',
        dbProduct: createMockProduct({
          id: PRODUCT_ID_1,
          isActive: true,
          category: createMockCategory({ isActive: false }),
        }),
      },
    ])(
      'ném 400 PRODUCT_NOT_AVAILABLE kèm details { productId } khi $name (BR-001, BR-015)',
      async ({ dbProduct }) => {
        const { service, wishlistInsertExecute } = createServiceHarness({ dbProduct });

        const appError = await expectAppError(
          () => service.add(USER_ID, PRODUCT_ID_1),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.PRODUCT_NOT_AVAILABLE,
        );

        expect(appError.details).toEqual({ productId: PRODUCT_ID_1 });
        expect(wishlistInsertExecute).not.toHaveBeenCalled();
      },
    );

    it.each([
      {
        name: 'lỗi FK violation PG 23503',
        error: createPgError('23503', 'violates foreign key constraint'),
      },
      {
        name: 'lỗi DB không xác định',
        error: new Error('database connection lost'),
      },
    ])('rethrow $name khi insert thất bại', async ({ error }) => {
      const availableProduct = createMockProduct({
        id: PRODUCT_ID_1,
        isActive: true,
        category: createMockCategory({ isActive: true }),
      });
      const { service } = createServiceHarness({
        dbProduct: availableProduct,
        insertError: error,
      });

      await expect(service.add(USER_ID, PRODUCT_ID_1)).rejects.toBe(error);
    });
  });

  describe('WishlistsService.remove (DELETE /api/v1/wishlists/:productId)', () => {
    it('xóa bản ghi wishlist theo đúng cặp { userId, productId } và trả về { removed: true, productId } (FR-027)', async () => {
      const { service, wishlistDelete } = createServiceHarness({ deleteAffected: 1 });

      const result = await service.remove(USER_ID, PRODUCT_ID_1);

      expect(wishlistDelete).toHaveBeenCalledWith({
        userId: USER_ID,
        productId: PRODUCT_ID_1,
      });
      expect(result).toEqual({ removed: true, productId: PRODUCT_ID_1 });
    });

    it('idempotent trả về { removed: true, productId } ngay cả khi mục không tồn tại hoặc đã bị xóa trước đó (BR-015, NFR-013)', async () => {
      const { service, wishlistDelete } = createServiceHarness({ deleteAffected: 0 });

      const result = await service.remove(USER_ID, PRODUCT_ID_2);

      expect(wishlistDelete).toHaveBeenCalledWith({
        userId: USER_ID,
        productId: PRODUCT_ID_2,
      });
      expect(result).toEqual({ removed: true, productId: PRODUCT_ID_2 });
    });

    it('cho phép xóa sản phẩm đã bị ẩn/không khả dụng (không kiểm tra productRepository) và cô lập theo đúng userId hiện tại (BR-015)', async () => {
      const { service, wishlistDelete, productCreateQueryBuilder } = createServiceHarness({
        deleteAffected: 1,
      });

      const result = await service.remove(OTHER_USER_ID, PRODUCT_ID_1);

      expect(productCreateQueryBuilder).not.toHaveBeenCalled();
      expect(wishlistDelete).toHaveBeenCalledWith({
        userId: OTHER_USER_ID,
        productId: PRODUCT_ID_1,
      });
      expect(result).toEqual({ removed: true, productId: PRODUCT_ID_1 });
    });
  });

  describe('WishlistsController', () => {
    it('áp dụng @Roles(UserRole.CUSTOMER) ở cấp controller, KHÔNG gắn @Public() và KHÔNG gắn ThrottlerGuard (FR-027, NFR-002, ADR-003)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, WishlistsController)).toBe('wishlists');
      expect(Reflect.getMetadata(ROLES_KEY, WishlistsController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, WishlistsController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, WishlistsController)).toBeUndefined();

      for (const methodName of ['findAll', 'add', 'remove'] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(
          WishlistsController.prototype,
          methodName,
        );
        const handler = descriptor?.value as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }
    });

    it('đặt @HttpCode(HttpStatus.OK) cho POST /wishlists/:productId và dùng AppParseUUIDPipe cho :productId trên POST & DELETE (api-specification §1 & §2.9)', () => {
      const findAllHandler = Object.getOwnPropertyDescriptor(
        WishlistsController.prototype,
        'findAll',
      )?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, findAllHandler)).toBe(RequestMethod.GET);
      expect(Reflect.getMetadata(PATH_METADATA, findAllHandler)).toBe('/');

      const addHandler = Object.getOwnPropertyDescriptor(WishlistsController.prototype, 'add')
        ?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, addHandler)).toBe(RequestMethod.POST);
      expect(Reflect.getMetadata(PATH_METADATA, addHandler)).toBe(':productId');
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, addHandler)).toBe(HttpStatus.OK);

      const deleteHandler = Object.getOwnPropertyDescriptor(WishlistsController.prototype, 'remove')
        ?.value as object;
      expect(Reflect.getMetadata(METHOD_METADATA, deleteHandler)).toBe(RequestMethod.DELETE);
      expect(Reflect.getMetadata(PATH_METADATA, deleteHandler)).toBe(':productId');

      for (const methodName of ['add', 'remove'] as const) {
        const routeArgs = Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          WishlistsController,
          methodName,
        ) as Record<string, { data?: string; pipes?: unknown[] }>;
        const productIdArg = Object.values(routeArgs).find((arg) => arg.data === 'productId');
        expect(productIdArg?.pipes).toContain(AppParseUUIDPipe);
      }
    });

    it('findAll ủy quyền đúng currentUser.sub và query cho WishlistsService.findAllByUser', async () => {
      const expectedResponse = {
        data: [],
        meta: { page: 2, limit: 10, totalItems: 0, totalPages: 0 },
      };
      const mockService = {
        findAllByUser: jest.fn().mockResolvedValue(expectedResponse),
      };
      const controller = new WishlistsController(mockService as unknown as WishlistsService);
      const currentUser: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };
      const query = plainToInstance(PaginationQueryDto, { page: 2, limit: 10 });

      await expect(controller.findAll(currentUser, query)).resolves.toBe(expectedResponse);
      expect(mockService.findAllByUser).toHaveBeenCalledWith(USER_ID, query);
    });

    it('add ủy quyền đúng currentUser.sub và productId cho WishlistsService.add', async () => {
      const expectedResponse = { added: true, productId: PRODUCT_ID_1 };
      const mockService = {
        add: jest.fn().mockResolvedValue(expectedResponse),
      };
      const controller = new WishlistsController(mockService as unknown as WishlistsService);
      const currentUser: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };

      await expect(controller.add(currentUser, PRODUCT_ID_1)).resolves.toEqual(expectedResponse);
      expect(mockService.add).toHaveBeenCalledWith(USER_ID, PRODUCT_ID_1);
    });

    it('remove ủy quyền đúng currentUser.sub và productId cho WishlistsService.remove', async () => {
      const expectedResponse = { removed: true, productId: PRODUCT_ID_1 };
      const mockService = {
        remove: jest.fn().mockResolvedValue(expectedResponse),
      };
      const controller = new WishlistsController(mockService as unknown as WishlistsService);
      const currentUser: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };

      await expect(controller.remove(currentUser, PRODUCT_ID_1)).resolves.toEqual(expectedResponse);
      expect(mockService.remove).toHaveBeenCalledWith(USER_ID, PRODUCT_ID_1);
    });
  });
});
