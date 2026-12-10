import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  getMetadataArgsStorage,
  QueryFailedError,
  type DataSource,
  type EntityManager,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  CareLevel,
  LightRequirement,
  PG_ENUM_NAMES,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { CategoriesService } from '../categories/categories.service';
import { type Category } from '../categories/entities/category.entity';
import { UploadsService } from '../uploads/uploads.service';
import { AdminProductsController } from './admin-products.controller';
import { AdjustProductStockDto } from './dto/adjust-product-stock.dto';
import { AdminProductsQueryDto } from './dto/admin-products-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import { ProductsService } from './products.service';

const PRODUCT_ID = '30000000-0000-4000-8000-000000000001';
const CATEGORY_ID = '20000000-0000-4000-8000-000000000001';
const OTHER_CATEGORY_ID = '20000000-0000-4000-8000-000000000002';
const IMAGE_KEY_1 = 'products/550e8400-e29b-41d4-a716-446655440000.jpg';
const IMAGE_KEY_2 = 'products/660e8400-e29b-41d4-a716-446655440001.png';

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

function createMockCategory(overrides: Partial<Category> = {}): Category {
  const now = new Date('2026-12-10T02:00:00.000Z');
  return {
    id: CATEGORY_ID,
    name: 'Cây Nội Thất',
    slug: 'cay-noi-that',
    isActive: true,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockProductImage(overrides: Partial<ProductImage> = {}): ProductImage {
  const now = new Date('2026-12-10T02:00:00.000Z');
  return {
    id: '40000000-0000-4000-8000-000000000001',
    productId: PRODUCT_ID,
    product: {} as Product,
    key: IMAGE_KEY_1,
    sortOrder: 0,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockProduct(overrides: Partial<Product> = {}): Product {
  const now = new Date('2026-12-10T02:00:00.000Z');
  return {
    id: PRODUCT_ID,
    categoryId: CATEGORY_ID,
    category: createMockCategory(),
    name: 'Cây Trầu Bà Lá Xẻ',
    scientificName: 'Monstera deliciosa',
    description: 'Cây nội thất lá xẻ độc đáo.',
    searchText: 'cay trau ba la xe monstera deliciosa',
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
    toxicityNote: 'Nhựa gây kích ứng nhẹ.',
    careTips: ['Lau lá hàng tuần'],
    avgRating: 4.5,
    ratingCount: 3,
    images: [createMockProductImage()],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function mockTransaction(mockManager: EntityManager): DataSource['transaction'] {
  return jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
    cb(mockManager),
  ) as unknown as DataSource['transaction'];
}

function createValidCreatePlantPayload(overrides: Record<string, unknown> = {}) {
  return {
    categoryId: CATEGORY_ID,
    name: '  Cây Trầu Bà Lá Xẻ  ',
    description: '  Cây nội thất lá xẻ độc đáo.  ',
    productType: ProductType.PLANT,
    price: 250_000,
    imageKeys: [IMAGE_KEY_1, IMAGE_KEY_2],
    size: ProductSize.MEDIUM,
    soilType: SoilType.WELL_DRAINING,
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: 5,
    careLevel: CareLevel.EASY,
    isPetFriendly: false,
    scientificName: 'Monstera deliciosa',
    toxicityNote: 'Nhựa gây kích ứng nhẹ.',
    careTips: ['Lau lá hàng tuần'],
    ...overrides,
  };
}

interface MockProductsDeps {
  productRepository: Partial<Repository<Product>>;
  productImageRepository: Partial<Repository<ProductImage>>;
  dataSource: Partial<DataSource>;
  categoriesService: Partial<CategoriesService>;
  uploadsService: Partial<UploadsService>;
}

function createProductsService(overrides: Partial<MockProductsDeps> = {}) {
  const defaultProductRepo: Partial<Repository<Product>> = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const defaultImageRepo: Partial<Repository<ProductImage>> = {};
  const defaultDataSource: Partial<DataSource> = {
    transaction: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const defaultCategoriesService: Partial<CategoriesService> = {
    findById: jest.fn(),
  };
  const defaultUploadsService: Partial<UploadsService> = {
    productImageExists: jest.fn().mockResolvedValue(true),
    buildPublicUrl: jest.fn((key: string) => `http://localhost:3000/uploads/${key}`),
  };

  const productRepository = { ...defaultProductRepo, ...overrides.productRepository };
  const productImageRepository = { ...defaultImageRepo, ...overrides.productImageRepository };
  const dataSource = { ...defaultDataSource, ...overrides.dataSource };
  const categoriesService = { ...defaultCategoriesService, ...overrides.categoriesService };
  const uploadsService = { ...defaultUploadsService, ...overrides.uploadsService };

  const service = new ProductsService(
    productRepository as unknown as Repository<Product>,
    productImageRepository as unknown as Repository<ProductImage>,
    dataSource as unknown as DataSource,
    categoriesService as unknown as CategoriesService,
    uploadsService as unknown as UploadsService,
  );

  return {
    service,
    productRepository,
    productImageRepository,
    dataSource,
    categoriesService,
    uploadsService,
  };
}

describe('ProductsModule Metadata & DTOs (T-110)', () => {
  describe('Product & ProductImage entity metadata', () => {
    it('nên ánh xạ đúng các cột bảng products và product_images (data-model.md)', () => {
      const productCols = getMetadataArgsStorage().columns.filter((c) => c.target === Product);
      const colMap = new Map(productCols.map((c) => [c.propertyName, c]));

      expect(colMap.get('categoryId')?.options.type).toBe('uuid');
      expect(colMap.get('name')?.options.length).toBe(200);
      expect(colMap.get('scientificName')?.options.nullable).toBe(true);
      expect(colMap.get('description')?.options.type).toBe('text');
      expect(colMap.get('searchText')?.options.type).toBe('text');
      expect(colMap.get('productType')?.options.enumName).toBe(PG_ENUM_NAMES.PRODUCT_TYPE);
      expect(colMap.get('price')?.options.type).toBe('integer');
      expect(colMap.get('stock')?.options.type).toBe('integer');
      expect(colMap.get('stock')?.options.default).toBe(0);
      expect(colMap.get('isActive')?.options.default).toBe(true);
      expect(colMap.get('careTips')?.options.type).toBe('jsonb');
      expect(colMap.get('avgRating')?.options.type).toBe('double precision');
      expect(colMap.get('avgRating')?.options.default).toBe(0);
      expect(colMap.get('ratingCount')?.options.default).toBe(0);

      const imageCols = getMetadataArgsStorage().columns.filter((c) => c.target === ProductImage);
      const imageColMap = new Map(imageCols.map((c) => [c.propertyName, c]));
      expect(imageColMap.get('productId')?.options.type).toBe('uuid');
      expect(imageColMap.get('key')?.options.length).toBe(255);
      expect(imageColMap.get('sortOrder')?.options.default).toBe(0);

      const uniques = getMetadataArgsStorage().uniques.filter((u) => u.target === ProductImage);
      expect(uniques.some((u) => u.name === 'uq_product_images_product_key')).toBe(true);
    });
  });

  describe('DTO validation & transforms', () => {
    const pipe = createGlobalValidationPipe();

    it('nên parse isActive="false" thành boolean false trong AdminProductsQueryDto qua @TransformBoolean (NFR-003)', async () => {
      const parsed = (await pipe.transform(
        { isActive: 'false', q: '  Đất trồng  ', page: '2', limit: '10' },
        { type: 'query', metatype: AdminProductsQueryDto },
      )) as AdminProductsQueryDto;

      expect(parsed.isActive).toBe(false);
      expect(parsed.q).toBe('Đất trồng');
      expect(parsed.page).toBe(2);
      expect(parsed.limit).toBe(10);

      await expectAppError(
        () =>
          pipe.transform({ isActive: 'yes' }, { type: 'query', metatype: AdminProductsQueryDto }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên validate price 1000..50000000, imageKeys 1..10 không trùng và không nhận stock ở CreateProductDto', async () => {
      const valid = (await pipe.transform(createValidCreatePlantPayload(), {
        type: 'body',
        metatype: CreateProductDto,
      })) as CreateProductDto;
      expect(valid.name).toBe('Cây Trầu Bà Lá Xẻ');
      expect(valid.description).toBe('Cây nội thất lá xẻ độc đáo.');

      await expectAppError(
        () =>
          pipe.transform(createValidCreatePlantPayload({ stock: 10 }), {
            type: 'body',
            metatype: CreateProductDto,
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      for (const invalidOverride of [
        { price: 999 },
        { price: 50_000_001 },
        { imageKeys: [] },
        { imageKeys: [IMAGE_KEY_1, IMAGE_KEY_1] },
        {
          imageKeys: Array.from(
            { length: 11 },
            (_, idx) => `products/550e8400-e29b-41d4-a716-44665544000${idx}.jpg`,
          ),
        },
        { wateringIntervalDays: 0 },
        { wateringIntervalDays: 31 },
        { careTips: Array.from({ length: 21 }, (_, idx) => `Tip ${idx}`) },
      ]) {
        await expectAppError(
          () =>
            pipe.transform(createValidCreatePlantPayload(invalidOverride), {
              type: 'body',
              metatype: CreateProductDto,
            }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
    });

    it('nên chặn stock và productType trong UpdateProductDto bằng ValidationPipe forbidNonWhitelisted (FR-015, NFR-003)', async () => {
      await expectAppError(
        () => pipe.transform({ stock: 99 }, { type: 'body', metatype: UpdateProductDto }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      await expectAppError(
        () =>
          pipe.transform(
            { productType: ProductType.POT },
            { type: 'body', metatype: UpdateProductDto },
          ),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên chặn null trên các trường cốt lõi của UpdateProductDto (categoryId, name, description, price, isActive, imageKeys)', async () => {
      for (const field of [
        'categoryId',
        'name',
        'description',
        'price',
        'isActive',
        'imageKeys',
      ] as const) {
        await expectAppError(
          () => pipe.transform({ [field]: null }, { type: 'body', metatype: UpdateProductDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }

      const emptyDto = plainToInstance(UpdateProductDto, {});
      expect(validateSync(emptyDto)).toHaveLength(0);

      const nullableMatrixDto = plainToInstance(UpdateProductDto, {
        size: null,
        scientificName: null,
      });
      expect(validateSync(nullableMatrixDto)).toHaveLength(0);
    });

    it('nên từ chối delta = 0 hoặc số thực ở AdjustProductStockDto', async () => {
      const validPositive = plainToInstance(AdjustProductStockDto, { delta: 5 });
      const validNegative = plainToInstance(AdjustProductStockDto, { delta: -3 });
      expect(validateSync(validPositive)).toHaveLength(0);
      expect(validateSync(validNegative)).toHaveLength(0);

      for (const delta of [0, 1.5, '5']) {
        await expectAppError(
          () => pipe.transform({ delta }, { type: 'body', metatype: AdjustProductStockDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }
    });
  });
});

describe('ProductsService (T-110)', () => {
  describe('findAllAdmin', () => {
    it('nên trả danh sách phân trang bao gồm cả sản phẩm/danh mục đang ẩn (FR-015)', async () => {
      const hiddenProduct = createMockProduct({
        isActive: false,
        images: [
          createMockProductImage({ key: IMAGE_KEY_2, sortOrder: 1 }),
          createMockProductImage({ key: IMAGE_KEY_1, sortOrder: 0 }),
        ],
      });
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[hiddenProduct], 1]),
      };
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      const result = await service.findAllAdmin({ page: 1, limit: 20 });

      expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('product.images', 'image');
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.orderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('image.sortOrder', 'ASC');
      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(20);
      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        totalItems: 1,
        totalPages: 1,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0].isActive).toBe(false);
      expect(result.data[0].thumbnailUrl).toBe(`http://localhost:3000/uploads/${IMAGE_KEY_1}`);
    });

    it('nên lọc đúng theo isActive, categoryId, productType và từ khóa q đã escape ILIKE (NFR-011)', async () => {
      const qb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[], 0]),
      };
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await service.findAllAdmin({
        page: 2,
        limit: 10,
        isActive: false,
        categoryId: CATEGORY_ID,
        productType: ProductType.PLANT,
        q: 'Đất_50%',
      });

      expect(qb.andWhere).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: false });
      expect(qb.andWhere).toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.PLANT,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('product.categoryId = :categoryId', {
        categoryId: CATEGORY_ID,
      });
      expect(qb.andWhere).toHaveBeenCalledWith(`product.searchText ILIKE :q ESCAPE '\\'`, {
        q: '%dat\\_50\\%%',
      });
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
    });

    it('nên gán thumbnailUrl là null nếu sản phẩm không có ảnh', () => {
      const { service } = createProductsService();
      const productWithoutImages = createMockProduct({ images: [] });

      const dto = service.toAdminListItemDto(productWithoutImages);
      expect(dto.thumbnailUrl).toBeNull();
    });
  });

  describe('findOneAdmin', () => {
    it('nên trả chi tiết sản phẩm kể cả khi không khả dụng và sắp xếp images theo sortOrder ASC (FR-015)', async () => {
      const product = createMockProduct({
        isActive: false,
        images: [
          createMockProductImage({ id: 'img-2', key: IMAGE_KEY_2, sortOrder: 1 }),
          createMockProductImage({ id: 'img-1', key: IMAGE_KEY_1, sortOrder: 0 }),
        ],
      });
      const findOne = jest.fn().mockResolvedValue(product);
      const { service } = createProductsService({
        productRepository: { findOne },
      });

      const result = await service.findOneAdmin(PRODUCT_ID);

      expect(findOne).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        relations: { images: true },
      });
      expect(result.isActive).toBe(false);
      expect(result.images.map((i) => i.key)).toEqual([IMAGE_KEY_1, IMAGE_KEY_2]);
      expect(result.images[0].url).toBe(`http://localhost:3000/uploads/${IMAGE_KEY_1}`);
    });

    it('nên ném 404 NOT_FOUND khi sản phẩm không tồn tại', async () => {
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(null) },
      });

      await expectAppError(
        () => service.findOneAdmin(PRODUCT_ID),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });

  describe('create', () => {
    it('nên tạo mới sản phẩm với stock = 0, searchText chuẩn hóa và product_images theo sortOrder (FR-015, BR-009)', async () => {
      const saveProduct = jest.fn().mockImplementation((payload: Partial<Product>) =>
        Promise.resolve(
          createMockProduct({
            ...payload,
            stock: 0,
          }),
        ),
      );
      const saveImages = jest.fn().mockImplementation((items: Array<Partial<ProductImage>>) =>
        Promise.resolve(
          items.map((item, idx) =>
            createMockProductImage({
              id: `img-${idx}`,
              key: item.key,
              sortOrder: item.sortOrder,
            }),
          ),
        ),
      );
      const mockManager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Product) return { save: saveProduct };
          if (entity === ProductImage) return { save: saveImages };
          throw new Error('Unexpected entity');
        }),
      } as unknown as EntityManager;

      const { service, categoriesService, uploadsService } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(createMockCategory()) },
        dataSource: {
          transaction: mockTransaction(mockManager),
        },
      });

      const dto = createValidCreatePlantPayload({
        name: 'Cây Trầu Bà Lá Xẻ',
        scientificName: 'Monstera deliciosa',
      });

      const result = await service.create(dto);

      expect(categoriesService.findById).toHaveBeenCalledWith(CATEGORY_ID);
      expect(uploadsService.productImageExists).toHaveBeenCalledTimes(2);
      expect(saveProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          stock: 0,
          isActive: true,
          searchText: 'cay trau ba la xe monstera deliciosa',
        }),
      );
      expect(saveImages).toHaveBeenCalledWith([
        expect.objectContaining({ key: IMAGE_KEY_1, productId: PRODUCT_ID, sortOrder: 0 }),
        expect.objectContaining({ key: IMAGE_KEY_2, productId: PRODUCT_ID, sortOrder: 1 }),
      ]);
      expect(result.stock).toBe(0);
      expect(result.images).toHaveLength(2);
    });

    it('nên bỏ qua trường không áp dụng và không đưa scientificName bị bỏ qua của POT vào searchText (BR-009)', async () => {
      const saveProduct = jest
        .fn()
        .mockImplementation((payload: Partial<Product>) =>
          Promise.resolve(createMockProduct(payload)),
        );
      const saveImages = jest.fn().mockResolvedValue([createMockProductImage()]);
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product ? { save: saveProduct } : { save: saveImages },
        ),
      } as unknown as EntityManager;

      const { service } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(createMockCategory()) },
        dataSource: {
          transaction: mockTransaction(mockManager),
        },
      });

      const dto: CreateProductDto = {
        categoryId: CATEGORY_ID,
        name: 'Chậu Sứ Trắng',
        description: 'Chậu sứ tráng men.',
        productType: ProductType.POT,
        price: 120_000,
        imageKeys: [IMAGE_KEY_1],
        size: ProductSize.MEDIUM,
        scientificName: 'ShouldBeIgnored',
      };

      await service.create(dto);

      expect(saveProduct).toHaveBeenCalledWith(
        expect.objectContaining({
          scientificName: null,
          searchText: 'chau su trang',
        }),
      );
    });

    it('nên ném 404 NOT_FOUND khi categoryId không tồn tại', async () => {
      const transaction = jest.fn();
      const { service } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(null) },
        dataSource: { transaction },
      });

      await expectAppError(
        () => service.create(createValidCreatePlantPayload()),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
      expect(transaction).not.toHaveBeenCalled();
    });

    it('nên ném 400 INVALID_IMAGE_KEY khi imageKeys có key sai regex hoặc file không tồn tại trên volume (NFR-007)', async () => {
      const transaction = jest.fn();
      const { service } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(createMockCategory()) },
        uploadsService: {
          productImageExists: jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false),
        },
        dataSource: { transaction },
      });

      await expectAppError(
        () => service.create(createValidCreatePlantPayload()),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_IMAGE_KEY,
      );
      expect(transaction).not.toHaveBeenCalled();
    });

    it('nên ném 404 NOT_FOUND khi PostgreSQL trả mã lỗi FK 23503 lúc tạo sản phẩm và ném lại lỗi khác', async () => {
      const pgFkError = new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error('fk_products_category'), { code: '23503' }),
      );
      const { service } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(createMockCategory()) },
        dataSource: {
          transaction: jest
            .fn()
            .mockRejectedValueOnce(pgFkError)
            .mockRejectedValueOnce(new Error('db down')),
        },
      });

      await expectAppError(
        () => service.create(createValidCreatePlantPayload()),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      await expect(service.create(createValidCreatePlantPayload())).rejects.toThrow('db down');
    });
  });

  describe('update', () => {
    it('nên ném 404 NOT_FOUND khi sản phẩm hoặc categoryId mới không tồn tại', async () => {
      const { service: missingProdService } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(null) },
      });
      await expectAppError(
        () => missingProdService.update(PRODUCT_ID, { name: 'Mới' }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      const { service: missingCatService } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(createMockProduct()) },
        categoriesService: { findById: jest.fn().mockResolvedValue(null) },
      });
      await expectAppError(
        () => missingCatService.update(PRODUCT_ID, { categoryId: OTHER_CATEGORY_ID }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('nên ném 400 VALIDATION_ERROR khi gửi null vào trường bắt buộc của productType hiện tại (BR-009)', async () => {
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(createMockProduct()) },
      });

      await expectAppError(
        () => service.update(PRODUCT_ID, { size: null }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên ném 400 INVALID_IMAGE_KEY khi imageKeys mới có key không hợp lệ/không tồn tại', async () => {
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(createMockProduct()) },
        uploadsService: { productImageExists: jest.fn().mockResolvedValue(false) },
      });

      await expectAppError(
        () => service.update(PRODUCT_ID, { imageKeys: [IMAGE_KEY_1] }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_IMAGE_KEY,
      );
    });

    it('nên cập nhật các trường cốt lõi (name, description, price, categoryId, isActive), không gửi stock/avgRating/ratingCount/productType vào DB và tính lại searchText khi xóa scientificName (C-1, NFR-011)', async () => {
      const existing = createMockProduct({
        name: 'Cây Cũ',
        scientificName: 'Old scientific',
        searchText: 'cay cu old scientific',
        stock: 99,
        avgRating: 4.8,
        ratingCount: 15,
      });
      const updatedEntity = createMockProduct({
        categoryId: OTHER_CATEGORY_ID,
        name: 'Cây Mới',
        description: 'Mô tả mới',
        price: 390_000,
        isActive: false,
        scientificName: null,
        searchText: 'cay moi',
        stock: 99,
        avgRating: 4.8,
        ratingCount: 15,
      });
      const findOne = jest
        .fn()
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(updatedEntity);
      const updateProduct = jest.fn().mockResolvedValue({ affected: 1 });
      const delImages = jest.fn();
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product ? { update: updateProduct } : { delete: delImages },
        ),
      } as unknown as EntityManager;

      const { service } = createProductsService({
        productRepository: { findOne },
        categoriesService: {
          findById: jest.fn().mockResolvedValue(createMockCategory({ id: OTHER_CATEGORY_ID })),
        },
        dataSource: {
          transaction: mockTransaction(mockManager),
        },
      });

      const result = await service.update(PRODUCT_ID, {
        categoryId: OTHER_CATEGORY_ID,
        name: 'Cây Mới',
        description: 'Mô tả mới',
        price: 390_000,
        isActive: false,
        scientificName: null,
      });

      expect(updateProduct).toHaveBeenCalledTimes(1);
      const [updatedId, payload] = updateProduct.mock.calls[0] as [string, Record<string, unknown>];
      expect(updatedId).toBe(PRODUCT_ID);
      expect(payload).toEqual({
        categoryId: OTHER_CATEGORY_ID,
        name: 'Cây Mới',
        description: 'Mô tả mới',
        price: 390_000,
        isActive: false,
        scientificName: null,
        searchText: 'cay moi',
      });
      expect(payload).not.toHaveProperty('stock');
      expect(payload).not.toHaveProperty('avgRating');
      expect(payload).not.toHaveProperty('ratingCount');
      expect(payload).not.toHaveProperty('productType');
      expect(delImages).not.toHaveBeenCalled();
      expect(result.name).toBe('Cây Mới');
      expect(result.scientificName).toBeNull();
    });

    it('nên thay thế toàn bộ product_images theo productId và bỏ qua update Product khi chỉ truyền imageKeys', async () => {
      const existing = createMockProduct();
      const updated = createMockProduct({
        images: [createMockProductImage({ key: IMAGE_KEY_2, sortOrder: 0 })],
      });
      const findOne = jest.fn().mockResolvedValueOnce(existing).mockResolvedValueOnce(updated);
      const updateProduct = jest.fn();
      const delImages = jest.fn().mockResolvedValue({ affected: 1 });
      const saveImages = jest.fn().mockResolvedValue(updated.images);
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product ? { update: updateProduct } : { delete: delImages, save: saveImages },
        ),
      } as unknown as EntityManager;

      const { service } = createProductsService({
        productRepository: { findOne },
        dataSource: {
          transaction: mockTransaction(mockManager),
        },
      });

      const result = await service.update(PRODUCT_ID, { imageKeys: [IMAGE_KEY_2] });

      expect(updateProduct).not.toHaveBeenCalled();
      expect(delImages).toHaveBeenCalledWith({ productId: PRODUCT_ID });
      expect(saveImages).toHaveBeenCalledWith([
        expect.objectContaining({ key: IMAGE_KEY_2, productId: PRODUCT_ID, sortOrder: 0 }),
      ]);
      expect(result.images.map((i) => i.key)).toEqual([IMAGE_KEY_2]);
    });

    it('nên ném 404 NOT_FOUND khi PostgreSQL trả mã lỗi FK 23503 lúc cập nhật sản phẩm', async () => {
      const pgFkError = new QueryFailedError(
        'UPDATE',
        [],
        Object.assign(new Error('fk_products_category'), { code: '23503' }),
      );
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(createMockProduct()) },
        categoriesService: {
          findById: jest.fn().mockResolvedValue(createMockCategory({ id: OTHER_CATEGORY_ID })),
        },
        dataSource: {
          transaction: jest.fn().mockRejectedValueOnce(pgFkError),
        },
      });

      await expectAppError(
        () => service.update(PRODUCT_ID, { categoryId: OTHER_CATEGORY_ID }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });

  describe('adjustStock', () => {
    it('nên cập nhật tồn kho nguyên tử thành công với delta dương và delta âm hợp lệ (NFR-009, ADR-006)', async () => {
      const execute = jest.fn().mockResolvedValue({
        affected: 1,
        raw: [{ id: PRODUCT_ID, stock: 15 }],
      });
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute,
      };
      const { service } = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      const result = await service.adjustStock(PRODUCT_ID, { delta: 5 });

      expect(qb.returning).toHaveBeenCalledWith('id, stock');
      expect(result).toEqual({ id: PRODUCT_ID, stock: 15 });
    });

    it('nên ném 404 NOT_FOUND khi sản phẩm không tồn tại', async () => {
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 0, raw: [] }),
      };
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(null) },
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await expectAppError(
        () => service.adjustStock(PRODUCT_ID, { delta: -5 }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('nên ném 409 STOCK_WOULD_BE_NEGATIVE khi stock + delta < 0 (NFR-009)', async () => {
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 0, raw: [] }),
      };
      const { service } = createProductsService({
        productRepository: {
          findOne: jest.fn().mockResolvedValue(createMockProduct({ stock: 2 })),
        },
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await expectAppError(
        () => service.adjustStock(PRODUCT_ID, { delta: -5 }),
        HttpStatus.CONFLICT,
        ERROR_CODES.STOCK_WOULD_BE_NEGATIVE,
      );
    });

    it('nên xử lý an toàn khi raw returning rỗng dù affected khác 0 (T-3)', async () => {
      const qb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1, raw: [] }),
      };
      const { service } = createProductsService({
        productRepository: { findOne: jest.fn().mockResolvedValue(null) },
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await expectAppError(
        () => service.adjustStock(PRODUCT_ID, { delta: 1 }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });
});

describe('AdminProductsController & auth metadata (T-110)', () => {
  it('nên gắn @Roles(ADMIN) ở cấp class, không gắn @Public() và ủy quyền đúng 5 routes tới ProductsService', async () => {
    expect(Reflect.getMetadata(ROLES_KEY, AdminProductsController)).toEqual([UserRole.ADMIN]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminProductsController)).toBeUndefined();

    const paginated = { data: [], meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } };
    const detail = { id: PRODUCT_ID };
    const stockRes = { id: PRODUCT_ID, stock: 5 };

    const productsService = {
      findAllAdmin: jest.fn().mockResolvedValue(paginated),
      findOneAdmin: jest.fn().mockResolvedValue(detail),
      create: jest.fn().mockResolvedValue(detail),
      update: jest.fn().mockResolvedValue(detail),
      adjustStock: jest.fn().mockResolvedValue(stockRes),
    };
    const controller = new AdminProductsController(productsService as unknown as ProductsService);

    const query: AdminProductsQueryDto = { page: 1, limit: 20 };
    expect(await controller.findAll(query)).toBe(paginated);
    expect(productsService.findAllAdmin).toHaveBeenCalledWith(query);

    expect(await controller.findOne(PRODUCT_ID)).toBe(detail);
    expect(productsService.findOneAdmin).toHaveBeenCalledWith(PRODUCT_ID);

    const createDto = createValidCreatePlantPayload();
    expect(await controller.create(createDto)).toBe(detail);
    expect(productsService.create).toHaveBeenCalledWith(createDto);

    const updateDto: UpdateProductDto = { name: 'Tên mới' };
    expect(await controller.update(PRODUCT_ID, updateDto)).toBe(detail);
    expect(productsService.update).toHaveBeenCalledWith(PRODUCT_ID, updateDto);

    const stockDto: AdjustProductStockDto = { delta: 5 };
    expect(await controller.adjustStock(PRODUCT_ID, stockDto)).toBe(stockRes);
    expect(productsService.adjustStock).toHaveBeenCalledWith(PRODUCT_ID, stockDto);
  });
});
