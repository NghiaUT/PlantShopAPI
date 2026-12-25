import 'reflect-metadata';
import { HttpStatus, Logger } from '@nestjs/common';
import { HTTP_CODE_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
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
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { CategoriesService } from '../categories/categories.service';
import { type Category } from '../categories/entities/category.entity';
import { UploadsService } from '../uploads/uploads.service';
import { AdminProductsController } from './admin-products.controller';
import { AdjustProductStockDto } from './dto/adjust-product-stock.dto';
import { AdminProductsQueryDto } from './dto/admin-products-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import { PublicProductsQueryDto } from './dto/public-products-query.dto';
import { RecommendPlantsDto } from './dto/recommend-plants.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import {
  CARE_TIP_MAX_LENGTH,
  LARGEST_DELTA_THRESHOLD,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  ProductSortOption,
  RECOMMENDED_ACCESSORIES_LIMIT,
  RECOMMENDED_PLANTS_LIMIT,
} from './products.constants';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { PlantMatchScoringService } from './services/plant-match-scoring.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { PRODUCT_RESTOCKED_EVENT } from '../../common/events/product-restocked.event';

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
  plantMatchScoringService: Partial<PlantMatchScoringService>;
  eventEmitter: Partial<EventEmitter2>;
}

function createProductsService(overrides: Partial<MockProductsDeps> = {}) {
  const defaultProductRepo: Partial<Repository<Product>> = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn(),
  };
  const defaultImageQb = {
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    setParameters: jest.fn().mockReturnThis(),
    getQuery: jest.fn().mockReturnValue('SELECT 1'),
    getParameters: jest.fn().mockReturnValue({}),
    getRawMany: jest.fn().mockResolvedValue([]),
  };
  const defaultImageRepo: Partial<Repository<ProductImage>> = {
    findOne: jest.fn(),
    createQueryBuilder: jest.fn().mockReturnValue(defaultImageQb),
  };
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
  const defaultPlantMatchScoringService: Partial<PlantMatchScoringService> =
    new PlantMatchScoringService();
  const defaultEventEmitter: Partial<EventEmitter2> = {
    emit: jest.fn(),
  };

  const productRepository = { ...defaultProductRepo, ...overrides.productRepository };
  const productImageRepository = { ...defaultImageRepo, ...overrides.productImageRepository };
  const dataSource = { ...defaultDataSource, ...overrides.dataSource };
  const categoriesService = { ...defaultCategoriesService, ...overrides.categoriesService };
  const uploadsService = { ...defaultUploadsService, ...overrides.uploadsService };
  const plantMatchScoringService =
    overrides.plantMatchScoringService ?? defaultPlantMatchScoringService;
  const eventEmitter = { ...defaultEventEmitter, ...overrides.eventEmitter };

  const service = new ProductsService(
    productRepository as unknown as Repository<Product>,
    productImageRepository as unknown as Repository<ProductImage>,
    dataSource as unknown as DataSource,
    categoriesService as unknown as CategoriesService,
    uploadsService as unknown as UploadsService,
    plantMatchScoringService as unknown as PlantMatchScoringService,
    eventEmitter as unknown as EventEmitter2,
  );

  return {
    service,
    productRepository,
    productImageRepository,
    dataSource,
    categoriesService,
    uploadsService,
    plantMatchScoringService,
    eventEmitter,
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

      const trimmedTips = (await pipe.transform(
        createValidCreatePlantPayload({
          description: 'a'.repeat(PRODUCT_DESCRIPTION_MAX_LENGTH),
          careTips: ['  Lau lá hàng tuần  ', 'a'.repeat(CARE_TIP_MAX_LENGTH)],
        }),
        { type: 'body', metatype: CreateProductDto },
      )) as CreateProductDto;
      expect(trimmedTips.careTips).toEqual(['Lau lá hàng tuần', 'a'.repeat(CARE_TIP_MAX_LENGTH)]);

      for (const invalidOverride of [
        { price: 999 },
        { price: 50_000_001 },
        { description: 'a'.repeat(PRODUCT_DESCRIPTION_MAX_LENGTH + 1) },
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
        { careTips: ['   '] },
        { careTips: ['a'.repeat(CARE_TIP_MAX_LENGTH + 1)] },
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

    it('nên từ chối delta = 0, số thực hoặc vượt ngưỡng LARGEST_DELTA_THRESHOLD ở AdjustProductStockDto', async () => {
      const validPositive = plainToInstance(AdjustProductStockDto, { delta: 5 });
      const validNegative = plainToInstance(AdjustProductStockDto, { delta: -3 });
      const validMax = plainToInstance(AdjustProductStockDto, { delta: LARGEST_DELTA_THRESHOLD });
      const validMin = plainToInstance(AdjustProductStockDto, {
        delta: -LARGEST_DELTA_THRESHOLD,
      });
      expect(validateSync(validPositive)).toHaveLength(0);
      expect(validateSync(validNegative)).toHaveLength(0);
      expect(validateSync(validMax)).toHaveLength(0);
      expect(validateSync(validMin)).toHaveLength(0);

      for (const delta of [
        0,
        1.5,
        '5',
        LARGEST_DELTA_THRESHOLD + 1,
        -LARGEST_DELTA_THRESHOLD - 1,
        3_000_000_000,
      ]) {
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
        select: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        skip: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        getManyAndCount: jest.fn().mockResolvedValue([[hiddenProduct], 1]),
      };
      const imageQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        setParameters: jest.fn().mockReturnThis(),
        getQuery: jest.fn().mockReturnValue('SELECT 1'),
        getParameters: jest.fn().mockReturnValue({}),
        getRawMany: jest
          .fn()
          .mockResolvedValue([{ productId: hiddenProduct.id, key: IMAGE_KEY_1 }]),
      };
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        productImageRepository: { createQueryBuilder: jest.fn().mockReturnValue(imageQb) },
      });

      const result = await service.findAllAdmin({ page: 1, limit: 20 });

      expect(qb.select).toHaveBeenCalledWith(
        expect.arrayContaining(['product.id', 'product.name']),
      );
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.orderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
      expect(qb.orderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(qb.addOrderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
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
        select: jest.fn().mockReturnThis(),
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
      const missingManager = {
        getRepository: jest.fn(() => ({ findOne: jest.fn().mockResolvedValue(null) })),
      } as unknown as EntityManager;
      const { service: missingProdService } = createProductsService({
        dataSource: { transaction: mockTransaction(missingManager) },
      });
      await expectAppError(
        () => missingProdService.update(PRODUCT_ID, { name: 'Mới' }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      const { service: missingCatService } = createProductsService({
        categoriesService: { findById: jest.fn().mockResolvedValue(null) },
      });
      await expectAppError(
        () => missingCatService.update(PRODUCT_ID, { categoryId: OTHER_CATEGORY_ID }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('nên ném 400 VALIDATION_ERROR khi gửi null vào trường bắt buộc của productType hiện tại (BR-009)', async () => {
      const mockManager = {
        getRepository: jest.fn(() => ({
          findOne: jest.fn().mockResolvedValue(createMockProduct()),
        })),
      } as unknown as EntityManager;
      const { service } = createProductsService({
        dataSource: { transaction: mockTransaction(mockManager) },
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
      const findOneTx = jest.fn().mockResolvedValue(existing);
      const findOne = jest.fn().mockResolvedValueOnce(updatedEntity);
      const updateProduct = jest.fn().mockResolvedValue({ affected: 1 });
      const delImages = jest.fn();
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product
            ? { findOne: findOneTx, update: updateProduct }
            : { delete: delImages },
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

      expect(findOneTx).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        lock: { mode: 'pessimistic_write' },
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
      const findOneTx = jest.fn().mockResolvedValue(existing);
      const findOne = jest.fn().mockResolvedValueOnce(updated);
      const updateProduct = jest.fn();
      const delImages = jest.fn().mockResolvedValue({ affected: 1 });
      const saveImages = jest.fn().mockResolvedValue(updated.images);
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product
            ? { findOne: findOneTx, update: updateProduct }
            : { delete: delImages, save: saveImages },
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

    it('nên khóa dòng trong transaction, không gọi update/delete khi dto rỗng ({}) và trả về findOneAdmin', async () => {
      const existing = createMockProduct();
      const findOneTx = jest.fn().mockResolvedValue(existing);
      const findOne = jest.fn().mockResolvedValueOnce(existing);
      const updateProduct = jest.fn();
      const delImages = jest.fn();
      const mockManager = {
        getRepository: jest.fn((entity: unknown) =>
          entity === Product
            ? { findOne: findOneTx, update: updateProduct }
            : { delete: delImages },
        ),
      } as unknown as EntityManager;
      const transaction = mockTransaction(mockManager);

      const { service } = createProductsService({
        productRepository: { findOne },
        dataSource: { transaction },
      });

      const result = await service.update(PRODUCT_ID, {});

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(findOneTx).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(updateProduct).not.toHaveBeenCalled();
      expect(delImages).not.toHaveBeenCalled();
      expect(findOne).toHaveBeenCalledTimes(1);
      expect(result.id).toBe(PRODUCT_ID);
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
    afterEach(() => {
      jest.restoreAllMocks();
    });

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

    it('nên phát sự kiện product.restocked sau commit khi oldStock === 0 && newStock > 0 và sản phẩm khả dụng (T-205, FR-028, BR-016)', async () => {
      jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
      const callOrder: string[] = [];

      const updateExecute = jest.fn().mockImplementation(() => {
        callOrder.push('update:execute');
        return Promise.resolve({
          affected: 1,
          raw: [{ id: PRODUCT_ID, stock: 5 }],
        });
      });
      const updateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: updateExecute,
      };
      const availabilityQb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockImplementation(() => {
          callOrder.push('availability:getRawOne');
          return Promise.resolve({ name: 'Cây Trầu Bà Lá Xẻ' });
        }),
      };
      const emit = jest.fn().mockImplementation(() => {
        callOrder.push('event:emit');
        return true;
      });
      const { service, productRepository } = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(updateQb) },
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(availabilityQb) },
        eventEmitter: { emit },
      });

      const result = await service.adjustStock(PRODUCT_ID, { delta: 5 });

      expect(result).toEqual({ id: PRODUCT_ID, stock: 5 });
      expect(productRepository.createQueryBuilder).toHaveBeenCalledWith('product');
      expect(availabilityQb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(availabilityQb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('product.isActive'),
        expect.objectContaining({ isActive: true }),
      );
      expect(availabilityQb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('category.isActive'),
        expect.objectContaining({ isActive: true }),
      );
      expect(emit).toHaveBeenCalledTimes(1);
      expect(emit).toHaveBeenCalledWith(PRODUCT_RESTOCKED_EVENT, {
        productId: PRODUCT_ID,
        productName: 'Cây Trầu Bà Lá Xẻ',
      });
      expect(callOrder).toEqual(['update:execute', 'availability:getRawOne', 'event:emit']);
    });

    it.each([
      {
        label: 'oldStock > 0 (5 -> 10)',
        delta: 5,
        newStock: 10,
      },
      {
        label: 'delta âm giữ kho dương (10 -> 5)',
        delta: -5,
        newStock: 5,
      },
      {
        label: 'delta âm đưa kho về 0 (5 -> 0)',
        delta: -5,
        newStock: 0,
      },
    ])(
      'không nên phát product.restocked khi $label (T-205, BR-016)',
      async ({ delta, newStock }) => {
        const updateQb = {
          update: jest.fn().mockReturnThis(),
          set: jest.fn().mockReturnThis(),
          where: jest.fn().mockReturnThis(),
          andWhere: jest.fn().mockReturnThis(),
          setParameter: jest.fn().mockReturnThis(),
          returning: jest.fn().mockReturnThis(),
          execute: jest.fn().mockResolvedValue({
            affected: 1,
            raw: [{ id: PRODUCT_ID, stock: newStock }],
          }),
        };
        const { service, productRepository, eventEmitter } = createProductsService({
          dataSource: { createQueryBuilder: jest.fn().mockReturnValue(updateQb) },
        });

        const result = await service.adjustStock(PRODUCT_ID, { delta });

        expect(result).toEqual({ id: PRODUCT_ID, stock: newStock });
        expect(productRepository.createQueryBuilder).not.toHaveBeenCalled();
        expect(eventEmitter.emit).not.toHaveBeenCalled();
      },
    );

    it('không nên phát product.restocked khi product.isActive = false hoặc category.isActive = false dù tồn kho 0 -> > 0 (T-205, BR-001, BR-016)', async () => {
      const updateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({
          affected: 1,
          raw: [{ id: PRODUCT_ID, stock: 5 }],
        }),
      };
      const availabilityQb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue(undefined),
      };
      const { service, eventEmitter } = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(updateQb) },
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(availabilityQb) },
      });

      const result = await service.adjustStock(PRODUCT_ID, { delta: 5 });

      expect(result).toEqual({ id: PRODUCT_ID, stock: 5 });
      expect(eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('không nên phát product.restocked khi UPDATE thất bại (404 NOT_FOUND hoặc 409 STOCK_WOULD_BE_NEGATIVE) (T-205, BR-016, NFR-013)', async () => {
      const emptyUpdateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 0, raw: [] }),
      };

      const notFoundHarness = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(emptyUpdateQb) },
        productRepository: { findOne: jest.fn().mockResolvedValue(null) },
      });
      await expectAppError(
        () => notFoundHarness.service.adjustStock(PRODUCT_ID, { delta: 5 }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
      expect(notFoundHarness.eventEmitter.emit).not.toHaveBeenCalled();

      const negativeHarness = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(emptyUpdateQb) },
        productRepository: {
          findOne: jest.fn().mockResolvedValue(createMockProduct({ stock: 1 })),
        },
      });
      await expectAppError(
        () => negativeHarness.service.adjustStock(PRODUCT_ID, { delta: -5 }),
        HttpStatus.CONFLICT,
        ERROR_CODES.STOCK_WOULD_BE_NEGATIVE,
      );
      expect(negativeHarness.eventEmitter.emit).not.toHaveBeenCalled();
    });

    it('nên giữ response adjustStock thành công (fail-safe) nếu eventEmitter.emit ném lỗi sau commit (T-205, NFR-013, ADR-010)', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const updateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({
          affected: 1,
          raw: [{ id: PRODUCT_ID, stock: 5 }],
        }),
      };
      const availabilityQb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockResolvedValue({ name: 'Cây Trầu Bà Lá Xẻ' }),
      };
      const { service } = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(updateQb) },
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(availabilityQb) },
        eventEmitter: {
          emit: jest.fn().mockImplementation(() => {
            throw new Error('Event emitter failed');
          }),
        },
      });

      const result = await service.adjustStock(PRODUCT_ID, { delta: 5 });

      expect(result).toEqual({ id: PRODUCT_ID, stock: 5 });
      expect(errorSpy).toHaveBeenCalledTimes(1);
    });

    it('nên giữ response adjustStock thành công (fail-safe) nếu truy vấn kiểm tra khả dụng sau commit gặp lỗi (T-205, NFR-013, ADR-010)', async () => {
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      const updateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({
          affected: 1,
          raw: [{ id: PRODUCT_ID, stock: 5 }],
        }),
      };
      const availabilityQb = {
        innerJoin: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        select: jest.fn().mockReturnThis(),
        getRawOne: jest.fn().mockRejectedValue(new Error('DB transient error after commit')),
      };
      const { service, eventEmitter } = createProductsService({
        dataSource: { createQueryBuilder: jest.fn().mockReturnValue(updateQb) },
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(availabilityQb) },
      });

      const result = await service.adjustStock(PRODUCT_ID, { delta: 5 });

      expect(result).toEqual({ id: PRODUCT_ID, stock: 5 });
      expect(eventEmitter.emit).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledTimes(1);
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

interface PublicProductQueryBuilderMock {
  innerJoin: jest.Mock;
  leftJoinAndSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  limit: jest.Mock;
  getManyAndCount: jest.Mock;
  getOne: jest.Mock;
  getMany: jest.Mock;
  select: jest.Mock;
  addSelect: jest.Mock;
}

function createPublicProductQueryBuilderMock(
  overrides: {
    getManyAndCountResult?: [Product[], number];
    getOneResult?: Product | null;
    getManyResult?: Product[];
  } = {},
): PublicProductQueryBuilderMock {
  const qb: PublicProductQueryBuilderMock = {
    innerJoin: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue(overrides.getManyAndCountResult ?? [[], 0]),
    getOne: jest.fn().mockResolvedValue(overrides.getOneResult ?? null),
    getMany: jest.fn().mockResolvedValue(overrides.getManyResult ?? []),
  };
  return qb;
}

describe('ProductsModule Public Search, Filter & Detail (T-111)', () => {
  describe('PublicProductsQueryDto validation & transforms (FR-012, NFR-003)', () => {
    const pipe = createGlobalValidationPipe();

    it('nên đặt giá trị mặc định page=1, limit=20, sort=newest và undefined cho các filter tùy chọn khi query rỗng', async () => {
      const parsed = (await pipe.transform(
        {},
        { type: 'query', metatype: PublicProductsQueryDto },
      )) as PublicProductsQueryDto;

      expect(parsed.page).toBe(1);
      expect(parsed.limit).toBe(20);
      expect(parsed.sort).toBe(ProductSortOption.NEWEST);
      expect(parsed.q).toBeUndefined();
      expect(parsed.categoryId).toBeUndefined();
      expect(parsed.productType).toBeUndefined();
      expect(parsed.minPrice).toBeUndefined();
      expect(parsed.maxPrice).toBeUndefined();
      expect(parsed.lightRequirement).toBeUndefined();
      expect(parsed.careLevel).toBeUndefined();
      expect(parsed.isPetFriendly).toBeUndefined();
    });

    it('nên parse và trim đầy đủ cả 11 trường hợp lệ trong PublicProductsQueryDto', async () => {
      const parsed = (await pipe.transform(
        {
          q: '  Cây Trầu Bà Lá Xẻ  ',
          categoryId: CATEGORY_ID,
          productType: ProductType.PLANT,
          minPrice: '100000',
          maxPrice: '500000',
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          careLevel: CareLevel.EASY,
          isPetFriendly: 'false',
          sort: ProductSortOption.PRICE_ASC,
          page: '2',
          limit: '15',
        },
        { type: 'query', metatype: PublicProductsQueryDto },
      )) as PublicProductsQueryDto;

      expect(parsed.q).toBe('Cây Trầu Bà Lá Xẻ');
      expect(parsed.categoryId).toBe(CATEGORY_ID);
      expect(parsed.productType).toBe(ProductType.PLANT);
      expect(parsed.minPrice).toBe(100_000);
      expect(parsed.maxPrice).toBe(500_000);
      expect(parsed.lightRequirement).toBe(LightRequirement.MEDIUM_LIGHT);
      expect(parsed.careLevel).toBe(CareLevel.EASY);
      expect(parsed.isPetFriendly).toBe(false);
      expect(parsed.sort).toBe(ProductSortOption.PRICE_ASC);
      expect(parsed.page).toBe(2);
      expect(parsed.limit).toBe(15);
    });

    it.each([
      { input: 'true', expected: true, type: 'string' },
      { input: 'false', expected: false, type: 'string' },
      { input: true, expected: true, type: 'bool' },
      { input: false, expected: false, type: 'bool' },
    ])(
      'nên parse isPetFriendly=$input (kiểu $type) -> $expected qua @TransformBoolean (NFR-003)',
      async ({ input, expected }) => {
        const parsed = (await pipe.transform(
          { isPetFriendly: input },
          { type: 'query', metatype: PublicProductsQueryDto },
        )) as PublicProductsQueryDto;

        expect(parsed.isPetFriendly).toBe(expected);
      },
    );

    it.each(['yes', 'no', '1', '0', '', 'TRUE', 'False', 1, 0, ['true', 'false']])(
      'nên từ chối isPetFriendly=%p với 400 VALIDATION_ERROR',
      async (invalidValue) => {
        await expectAppError(
          () =>
            pipe.transform(
              { isPetFriendly: invalidValue },
              { type: 'query', metatype: PublicProductsQueryDto },
            ),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      },
    );

    it.each(Object.values(ProductType))(
      'nên chấp nhận productType=%s hợp lệ',
      async (productType) => {
        const parsed = (await pipe.transform(
          { productType },
          { type: 'query', metatype: PublicProductsQueryDto },
        )) as PublicProductsQueryDto;

        expect(parsed.productType).toBe(productType);
      },
    );

    it.each(Object.values(LightRequirement))(
      'nên chấp nhận lightRequirement=%s hợp lệ',
      async (lightRequirement) => {
        const parsed = (await pipe.transform(
          { lightRequirement },
          { type: 'query', metatype: PublicProductsQueryDto },
        )) as PublicProductsQueryDto;

        expect(parsed.lightRequirement).toBe(lightRequirement);
      },
    );

    it.each(Object.values(CareLevel))('nên chấp nhận careLevel=%s hợp lệ', async (careLevel) => {
      const parsed = (await pipe.transform(
        { careLevel },
        { type: 'query', metatype: PublicProductsQueryDto },
      )) as PublicProductsQueryDto;

      expect(parsed.careLevel).toBe(careLevel);
    });

    it.each(Object.values(ProductSortOption))('nên chấp nhận sort=%s hợp lệ', async (sort) => {
      const parsed = (await pipe.transform(
        { sort },
        { type: 'query', metatype: PublicProductsQueryDto },
      )) as PublicProductsQueryDto;

      expect(parsed.sort).toBe(sort);
    });

    it.each([
      { name: 'q rỗng', input: { q: '' }, check: (dto: PublicProductsQueryDto) => dto.q === '' },
      {
        name: 'q chỉ có khoảng trắng -> trim thành rỗng',
        input: { q: '   ' },
        check: (dto: PublicProductsQueryDto) => dto.q === '',
      },
      {
        name: 'q đúng 200 ký tự',
        input: { q: 'a'.repeat(200) },
        check: (dto: PublicProductsQueryDto) => dto.q?.length === 200,
      },
      {
        name: 'q 200 ký tự có khoảng trắng đầu/cuối -> trim còn 200 ký tự',
        input: { q: `  ${'a'.repeat(200)}  ` },
        check: (dto: PublicProductsQueryDto) => dto.q?.length === 200,
      },
      {
        name: 'minPrice = "" -> bỏ qua (undefined)',
        input: { minPrice: '' },
        check: (dto: PublicProductsQueryDto) => dto.minPrice === undefined,
      },
      {
        name: 'maxPrice = "" -> bỏ qua (undefined)',
        input: { maxPrice: '' },
        check: (dto: PublicProductsQueryDto) => dto.maxPrice === undefined,
      },
      {
        name: 'minPrice = "" & maxPrice = "" -> bỏ qua cả hai (undefined)',
        input: { minPrice: '', maxPrice: '' },
        check: (dto: PublicProductsQueryDto) =>
          dto.minPrice === undefined && dto.maxPrice === undefined,
      },
      {
        name: 'minPrice = undefined & maxPrice = undefined -> giữ nguyên undefined',
        input: { minPrice: undefined, maxPrice: undefined },
        check: (dto: PublicProductsQueryDto) =>
          dto.minPrice === undefined && dto.maxPrice === undefined,
      },
      {
        name: 'minPrice = 1000 & maxPrice = 50000000',
        input: { minPrice: '1000', maxPrice: '50000000' },
        check: (dto: PublicProductsQueryDto) =>
          dto.minPrice === 1000 && dto.maxPrice === 50_000_000,
      },
      {
        name: 'page=1, limit=1 (biên nhỏ nhất)',
        input: { page: '1', limit: '1' },
        check: (dto: PublicProductsQueryDto) => dto.page === 1 && dto.limit === 1,
      },
      {
        name: 'page=10, limit=50 (biên lớn nhất)',
        input: { page: '10', limit: '50' },
        check: (dto: PublicProductsQueryDto) => dto.page === 10 && dto.limit === 50,
      },
    ])('nên chấp nhận giá trị biên hợp lệ: $name', async ({ input, check }) => {
      const parsed = (await pipe.transform(input, {
        type: 'query',
        metatype: PublicProductsQueryDto,
      })) as PublicProductsQueryDto;

      expect(check(parsed)).toBe(true);
    });

    it.each([
      { label: 'q vượt 200 ký tự', payload: { q: 'a'.repeat(201) } },
      { label: 'q không phải string (number)', payload: { q: 123 } },
      { label: 'q dạng mảng (trùng query key)', payload: { q: ['cay', 'chau'] } },
      { label: 'categoryId không phải UUID', payload: { categoryId: 'not-a-uuid' } },
      { label: 'categoryId quá ngắn', payload: { categoryId: '123' } },
      { label: 'categoryId rỗng', payload: { categoryId: '' } },
      { label: 'productType sai enum FLOWER', payload: { productType: 'FLOWER' } },
      { label: 'productType chữ thường', payload: { productType: 'plant' } },
      { label: 'productType rỗng', payload: { productType: '' } },
      { label: 'lightRequirement sai enum', payload: { lightRequirement: 'HIGH_LIGHT' } },
      { label: 'lightRequirement chữ thường', payload: { lightRequirement: 'low_light' } },
      { label: 'lightRequirement rỗng', payload: { lightRequirement: '' } },
      { label: 'careLevel sai enum', payload: { careLevel: 'EXPERT' } },
      { label: 'careLevel chữ thường', payload: { careLevel: 'easy' } },
      { label: 'careLevel rỗng', payload: { careLevel: '' } },
      { label: 'sort sai enum', payload: { sort: 'oldest' } },
      { label: 'sort viết hoa', payload: { sort: 'NEWEST' } },
      { label: 'sort rỗng', payload: { sort: '' } },
      { label: 'minPrice = -1', payload: { minPrice: '-1' } },
      { label: 'minPrice = -50000', payload: { minPrice: '-50000' } },
      { label: 'minPrice = 0 (< PRODUCT_PRICE_MIN)', payload: { minPrice: '0' } },
      { label: 'minPrice = 999 (< PRODUCT_PRICE_MIN)', payload: { minPrice: '999' } },
      { label: 'minPrice = 50000001 (> PRODUCT_PRICE_MAX)', payload: { minPrice: '50000001' } },
      { label: 'minPrice vượt int4 (9999999999)', payload: { minPrice: '9999999999' } },
      { label: 'minPrice số thực', payload: { minPrice: '100.5' } },
      { label: 'minPrice chuỗi chữ', payload: { minPrice: 'abc' } },
      { label: 'minPrice NaN', payload: { minPrice: 'NaN' } },
      { label: 'minPrice Infinity', payload: { minPrice: 'Infinity' } },
      { label: 'minPrice mảng', payload: { minPrice: ['1000', '2000'] } },
      { label: 'maxPrice = -1', payload: { maxPrice: '-1' } },
      { label: 'maxPrice = 0 (< PRODUCT_PRICE_MIN)', payload: { maxPrice: '0' } },
      { label: 'maxPrice = 999 (< PRODUCT_PRICE_MIN)', payload: { maxPrice: '999' } },
      { label: 'maxPrice = 50000001 (> PRODUCT_PRICE_MAX)', payload: { maxPrice: '50000001' } },
      { label: 'maxPrice vượt int4 (9999999999)', payload: { maxPrice: '9999999999' } },
      { label: 'maxPrice số thực', payload: { maxPrice: '250000.75' } },
      { label: 'maxPrice chuỗi chữ', payload: { maxPrice: 'xyz' } },
      { label: 'maxPrice Infinity', payload: { maxPrice: 'Infinity' } },
      { label: 'page = 0', payload: { page: '0' } },
      { label: 'page = -1', payload: { page: '-1' } },
      { label: 'page số thực', payload: { page: '1.5' } },
      { label: 'page chuỗi chữ', payload: { page: 'abc' } },
      { label: 'limit = 0', payload: { limit: '0' } },
      { label: 'limit = -5', payload: { limit: '-5' } },
      { label: 'limit = 51 (> MAX_LIMIT)', payload: { limit: '51' } },
      { label: 'limit số thực', payload: { limit: '10.5' } },
      { label: 'limit chuỗi chữ', payload: { limit: 'abc' } },
      { label: 'field ngoài whitelist: isActive', payload: { isActive: 'false' } },
      { label: 'field ngoài whitelist: stock', payload: { stock: '5' } },
      { label: 'field ngoài whitelist: hasPets', payload: { hasPets: 'true' } },
      { label: 'field ngoài whitelist: unknownField', payload: { unknownField: 'x' } },
    ])(
      'nên từ chối payload không hợp lệ ($label) với 400 VALIDATION_ERROR',
      async ({ payload }) => {
        const error = await expectAppError(
          () => pipe.transform(payload, { type: 'query', metatype: PublicProductsQueryDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        expect(Array.isArray(error.details)).toBe(true);
      },
    );
  });

  describe('ProductsService.findAllPublic (FR-012, BR-001, NFR-011)', () => {
    it('nên luôn lọc sản phẩm khả dụng (BR-001), join images và tính đúng meta phân trang', async () => {
      const qb = createPublicProductQueryBuilderMock({
        getManyAndCountResult: [[createMockProduct()], 21],
      });
      const { service, productRepository } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      const result = await service.findAllPublic({
        page: 2,
        limit: 10,
        sort: ProductSortOption.NEWEST,
      });

      expect(productRepository.createQueryBuilder).toHaveBeenCalledWith('product');
      expect(qb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(qb.select).toHaveBeenCalledWith(
        expect.arrayContaining(['product.id', 'product.name']),
      );
      expect(qb.leftJoinAndSelect).not.toHaveBeenCalled();
      expect(qb.where).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: true });
      expect(qb.andWhere).toHaveBeenCalledWith('category.isActive = :categoryActive', {
        categoryActive: true,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('product.id', 'ASC');
      expect(qb.orderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(qb.addOrderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 21,
        totalPages: 3,
      });
      expect(result.data).toHaveLength(1);
    });

    it('nên trả meta totalPages=0 và data=[] khi không có sản phẩm phù hợp', async () => {
      const qb = createPublicProductQueryBuilderMock({ getManyAndCountResult: [[], 0] });
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      const result = await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
      });

      expect(result).toEqual({
        data: [],
        meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      });
    });

    it('nên ném 400 VALIDATION_ERROR (details field minPrice) khi minPrice > maxPrice mà không query DB', async () => {
      const createQueryBuilder = jest.fn();
      const { service } = createProductsService({
        productRepository: { createQueryBuilder },
      });

      const error = await expectAppError(
        () =>
          service.findAllPublic({
            page: 1,
            limit: 20,
            sort: ProductSortOption.NEWEST,
            minPrice: 500_000,
            maxPrice: 100_000,
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      expect(createQueryBuilder).not.toHaveBeenCalled();
      expect(error.details).toEqual([{ field: 'minPrice', message: expect.any(String) as string }]);
    });

    it('nên cho phép minPrice === maxPrice, minPrice = 0 và maxPrice = 0', async () => {
      const qbEqual = createPublicProductQueryBuilderMock();
      const qbZeroMin = createPublicProductQueryBuilderMock();
      const qbZeroMax = createPublicProductQueryBuilderMock();
      const { service } = createProductsService({
        productRepository: {
          createQueryBuilder: jest
            .fn()
            .mockReturnValueOnce(qbEqual)
            .mockReturnValueOnce(qbZeroMin)
            .mockReturnValueOnce(qbZeroMax),
        },
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        minPrice: 250_000,
        maxPrice: 250_000,
      });
      expect(qbEqual.andWhere).toHaveBeenCalledWith('product.price >= :minPrice', {
        minPrice: 250_000,
      });
      expect(qbEqual.andWhere).toHaveBeenCalledWith('product.price <= :maxPrice', {
        maxPrice: 250_000,
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        minPrice: 0,
      });
      expect(qbZeroMin.andWhere).toHaveBeenCalledWith('product.price >= :minPrice', {
        minPrice: 0,
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        maxPrice: 0,
      });
      expect(qbZeroMax.andWhere).toHaveBeenCalledWith('product.price <= :maxPrice', {
        maxPrice: 0,
      });
    });

    it('nên tìm kiếm q không dấu (đ -> d), escape %, _, \\ với ILIKE ESCAPE, và bỏ qua q chỉ gồm khoảng trắng', async () => {
      const qbWithQ = createPublicProductQueryBuilderMock();
      const qbBlankQ = createPublicProductQueryBuilderMock();
      const { service } = createProductsService({
        productRepository: {
          createQueryBuilder: jest.fn().mockReturnValueOnce(qbWithQ).mockReturnValueOnce(qbBlankQ),
        },
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        q: '  Đất_trồng 50%\\cao cấp  ',
      });
      expect(qbWithQ.andWhere).toHaveBeenCalledWith("product.searchText ILIKE :q ESCAPE '\\'", {
        q: '%dat\\_trong 50\\%\\\\cao cap%',
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        q: '   ',
      });
      expect(qbBlankQ.andWhere).not.toHaveBeenCalledWith(
        "product.searchText ILIKE :q ESCAPE '\\'",
        expect.anything(),
      );
    });

    it('nên áp dụng bộ lọc categoryId và productType khi được truyền', async () => {
      const qb = createPublicProductQueryBuilderMock();
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
        categoryId: CATEGORY_ID,
        productType: ProductType.POT,
      });

      expect(qb.andWhere).toHaveBeenCalledWith('product.categoryId = :categoryId', {
        categoryId: CATEGORY_ID,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.POT,
      });
    });

    it.each([
      {
        name: 'chỉ có lightRequirement',
        filter: { lightRequirement: LightRequirement.LOW_LIGHT },
        expectedCalls: [
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          [
            'product.lightRequirement = :lightRequirement',
            { lightRequirement: LightRequirement.LOW_LIGHT },
          ],
        ],
      },
      {
        name: 'chỉ có careLevel',
        filter: { careLevel: CareLevel.HARD },
        expectedCalls: [
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          ['product.careLevel = :careLevel', { careLevel: CareLevel.HARD }],
        ],
      },
      {
        name: 'chỉ có isPetFriendly = true',
        filter: { isPetFriendly: true },
        expectedCalls: [
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          ['product.isPetFriendly = :isPetFriendly', { isPetFriendly: true }],
        ],
      },
      {
        name: 'chỉ có isPetFriendly = false (falsy vẫn lọc)',
        filter: { isPetFriendly: false },
        expectedCalls: [
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          ['product.isPetFriendly = :isPetFriendly', { isPetFriendly: false }],
        ],
      },
      {
        name: 'kết hợp cả 3 bộ lọc chăm sóc',
        filter: {
          lightRequirement: LightRequirement.BRIGHT_LIGHT,
          careLevel: CareLevel.MEDIUM,
          isPetFriendly: true,
        },
        expectedCalls: [
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          [
            'product.lightRequirement = :lightRequirement',
            { lightRequirement: LightRequirement.BRIGHT_LIGHT },
          ],
          ['product.careLevel = :careLevel', { careLevel: CareLevel.MEDIUM }],
          ['product.isPetFriendly = :isPetFriendly', { isPetFriendly: true }],
        ],
      },
      {
        name: 'productType=POT kèm isPetFriendly=true vẫn giữ cả 2 điều kiện để trả rỗng',
        filter: { productType: ProductType.POT, isPetFriendly: true },
        expectedCalls: [
          ['product.productType = :productType', { productType: ProductType.POT }],
          ['product.productType = :plantType', { plantType: ProductType.PLANT }],
          ['product.isPetFriendly = :isPetFriendly', { isPetFriendly: true }],
        ],
      },
    ])(
      'nên ép productType = PLANT khi có bộ lọc chăm sóc ($name)',
      async ({ filter, expectedCalls }) => {
        const qb = createPublicProductQueryBuilderMock();
        const { service } = createProductsService({
          productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        });

        await service.findAllPublic({
          page: 1,
          limit: 20,
          sort: ProductSortOption.NEWEST,
          ...filter,
        });

        for (const [clause, params] of expectedCalls) {
          expect(qb.andWhere).toHaveBeenCalledWith(clause, params);
        }
      },
    );

    it.each([
      {
        sort: ProductSortOption.NEWEST,
        expectedOrderBy: ['product.createdAt', 'DESC'],
        expectedAddOrderBy: [] as Array<[string, 'ASC' | 'DESC']>,
      },
      {
        sort: ProductSortOption.PRICE_ASC,
        expectedOrderBy: ['product.price', 'ASC'],
        expectedAddOrderBy: [['product.createdAt', 'DESC']] as Array<[string, 'ASC' | 'DESC']>,
      },
      {
        sort: ProductSortOption.PRICE_DESC,
        expectedOrderBy: ['product.price', 'DESC'],
        expectedAddOrderBy: [['product.createdAt', 'DESC']] as Array<[string, 'ASC' | 'DESC']>,
      },
      {
        sort: ProductSortOption.RATING_DESC,
        expectedOrderBy: ['product.avgRating', 'DESC'],
        expectedAddOrderBy: [['product.createdAt', 'DESC']] as Array<[string, 'ASC' | 'DESC']>,
      },
    ])(
      'nên sắp xếp đúng theo sort=$sort và không orderBy cột bảng con image.sortOrder',
      async ({ sort, expectedOrderBy, expectedAddOrderBy }) => {
        const qb = createPublicProductQueryBuilderMock();
        const { service } = createProductsService({
          productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        });

        await service.findAllPublic({ page: 1, limit: 20, sort });

        expect(qb.orderBy).toHaveBeenCalledWith(...expectedOrderBy);
        for (const call of expectedAddOrderBy) {
          expect(qb.addOrderBy).toHaveBeenCalledWith(...call);
        }
        expect(qb.orderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
        expect(qb.addOrderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      },
    );

    it('nên dùng mặc định newest (createdAt DESC) khi sort bị bỏ trống', async () => {
      const qb = createPublicProductQueryBuilderMock();
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      await service.findAllPublic({ page: 1, limit: 20 } as PublicProductsQueryDto);

      expect(qb.orderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
    });

    it('nên trả thumbnailUrl từ ảnh có sortOrder nhỏ nhất (hoặc null) và ẩn searchText/isActive/updatedAt', async () => {
      const productWithUnsortedImages = createMockProduct({
        images: [
          createMockProductImage({ id: 'img-2', key: IMAGE_KEY_2, sortOrder: 2 }),
          createMockProductImage({ id: 'img-0', key: IMAGE_KEY_1, sortOrder: 0 }),
          createMockProductImage({
            id: 'img-1',
            key: 'products/770e8400-e29b-41d4-a716-446655440002.webp',
            sortOrder: 1,
          }),
        ],
      });
      const productWithoutImages = createMockProduct({
        id: '30000000-0000-4000-8000-000000000002',
        images: [],
      });
      const qb = createPublicProductQueryBuilderMock({
        getManyAndCountResult: [[productWithUnsortedImages, productWithoutImages], 2],
      });
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
      });

      const result = await service.findAllPublic({
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
      });

      expect(result.data[0].thumbnailUrl).toBe(`http://localhost:3000/uploads/${IMAGE_KEY_1}`);
      expect(result.data[1].thumbnailUrl).toBeNull();
      expect(result.data[0]).not.toHaveProperty('isActive');
      expect(result.data[0]).not.toHaveProperty('searchText');
      expect(result.data[0]).not.toHaveProperty('updatedAt');
    });
  });

  describe('ProductsService.findOnePublic (FR-013, BR-001, BR-011)', () => {
    it('nên lọc theo sản phẩm khả dụng (BR-001) và ném 404 NOT_FOUND khi không tìm thấy hoặc bị ẩn', async () => {
      const mainQb = createPublicProductQueryBuilderMock({ getOneResult: null });
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(mainQb) },
      });

      await expectAppError(
        () => service.findOnePublic(PRODUCT_ID),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      expect(mainQb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(mainQb.leftJoinAndSelect).toHaveBeenCalledWith('product.images', 'image');
      expect(mainQb.where).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: true });
      expect(mainQb.andWhere).toHaveBeenCalledWith('category.isActive = :categoryActive', {
        categoryActive: true,
      });
      expect(mainQb.andWhere).toHaveBeenCalledWith('product.id = :id', { id: PRODUCT_ID });
    });

    it('nên trả chi tiết PLANT với images sắp xếp theo sortOrder ASC và recommendedAccessories (tối đa 4 POT + 4 SOIL, stock > 0, không gợi ý MEDICINE, không nhúng reviews)', async () => {
      const plant = createMockProduct({
        productType: ProductType.PLANT,
        size: ProductSize.MEDIUM,
        soilType: SoilType.WELL_DRAINING,
        images: [
          createMockProductImage({ id: 'img-2', key: IMAGE_KEY_2, sortOrder: 2 }),
          createMockProductImage({ id: 'img-0', key: IMAGE_KEY_1, sortOrder: 0 }),
        ],
      });
      const potItem = createMockProduct({
        id: '30000000-0000-4000-8000-000000000010',
        productType: ProductType.POT,
        size: ProductSize.MEDIUM,
        soilType: null,
        lightRequirement: null,
        careLevel: null,
        isPetFriendly: null,
        stock: 5,
      });
      const soilItem = createMockProduct({
        id: '30000000-0000-4000-8000-000000000011',
        productType: ProductType.SOIL_FERTILIZER,
        size: null,
        soilType: SoilType.WELL_DRAINING,
        lightRequirement: null,
        careLevel: null,
        isPetFriendly: null,
        stock: 8,
      });

      const mainQb = createPublicProductQueryBuilderMock({ getOneResult: plant });
      const potsQb = createPublicProductQueryBuilderMock({ getManyResult: [potItem] });
      const soilsQb = createPublicProductQueryBuilderMock({ getManyResult: [soilItem] });
      const createQueryBuilder = jest
        .fn()
        .mockReturnValueOnce(mainQb)
        .mockReturnValueOnce(potsQb)
        .mockReturnValueOnce(soilsQb);

      const { service } = createProductsService({
        productRepository: { createQueryBuilder },
      });

      const result = await service.findOnePublic(PRODUCT_ID);

      expect(createQueryBuilder).toHaveBeenCalledTimes(3);

      expect(potsQb.where).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: true });
      expect(potsQb.andWhere).toHaveBeenCalledWith('category.isActive = :categoryActive', {
        categoryActive: true,
      });
      expect(potsQb.andWhere).toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.POT,
      });
      expect(potsQb.andWhere).toHaveBeenCalledWith('product.size = :size', {
        size: ProductSize.MEDIUM,
      });
      expect(potsQb.andWhere).toHaveBeenCalledWith('product.stock > 0');
      expect(potsQb.orderBy).toHaveBeenCalledWith('product.avgRating', 'DESC');
      expect(potsQb.addOrderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
      expect(potsQb.addOrderBy).toHaveBeenCalledWith('product.id', 'ASC');
      expect(potsQb.orderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(potsQb.addOrderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(potsQb.take).toHaveBeenCalledWith(RECOMMENDED_ACCESSORIES_LIMIT);
      expect(potsQb.limit).not.toHaveBeenCalled();

      expect(soilsQb.where).toHaveBeenCalledWith('product.isActive = :isActive', {
        isActive: true,
      });
      expect(soilsQb.andWhere).toHaveBeenCalledWith('category.isActive = :categoryActive', {
        categoryActive: true,
      });
      expect(soilsQb.andWhere).toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.SOIL_FERTILIZER,
      });
      expect(soilsQb.andWhere).toHaveBeenCalledWith('product.soilType = :soilType', {
        soilType: SoilType.WELL_DRAINING,
      });
      expect(soilsQb.andWhere).toHaveBeenCalledWith('product.stock > 0');
      expect(soilsQb.orderBy).toHaveBeenCalledWith('product.avgRating', 'DESC');
      expect(soilsQb.addOrderBy).toHaveBeenCalledWith('product.createdAt', 'DESC');
      expect(soilsQb.addOrderBy).toHaveBeenCalledWith('product.id', 'ASC');
      expect(soilsQb.orderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(soilsQb.addOrderBy).not.toHaveBeenCalledWith('image.sortOrder', expect.anything());
      expect(soilsQb.take).toHaveBeenCalledWith(RECOMMENDED_ACCESSORIES_LIMIT);
      expect(soilsQb.limit).not.toHaveBeenCalled();

      expect(potsQb.andWhere).not.toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.MEDICINE,
      });
      expect(soilsQb.andWhere).not.toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.MEDICINE,
      });

      expect(result.images.map((img) => img.sortOrder)).toEqual([0, 2]);
      expect(result.images[0].url).toBe(`http://localhost:3000/uploads/${IMAGE_KEY_1}`);
      expect(result.recommendedAccessories.pots).toHaveLength(1);
      expect(result.recommendedAccessories.pots[0].id).toBe(potItem.id);
      expect(result.recommendedAccessories.soils).toHaveLength(1);
      expect(result.recommendedAccessories.soils[0].id).toBe(soilItem.id);
      expect(result).not.toHaveProperty('reviews');
      expect(result).not.toHaveProperty('isActive');
      expect(result).not.toHaveProperty('searchText');
      expect(result).not.toHaveProperty('updatedAt');
    });

    it('nên bỏ qua query phụ kiện tương ứng khi PLANT có size = null hoặc soilType = null', async () => {
      const plantNoSize = createMockProduct({
        productType: ProductType.PLANT,
        size: null,
        soilType: SoilType.STANDARD,
      });
      const soilItem = createMockProduct({
        id: '30000000-0000-4000-8000-000000000012',
        productType: ProductType.SOIL_FERTILIZER,
      });
      const qb1 = createPublicProductQueryBuilderMock({ getOneResult: plantNoSize });
      const soilsQb = createPublicProductQueryBuilderMock({ getManyResult: [soilItem] });
      const createQb1 = jest.fn().mockReturnValueOnce(qb1).mockReturnValueOnce(soilsQb);

      const { service: service1 } = createProductsService({
        productRepository: { createQueryBuilder: createQb1 },
      });
      const res1 = await service1.findOnePublic(PRODUCT_ID);
      expect(createQb1).toHaveBeenCalledTimes(2);
      expect(res1.recommendedAccessories.pots).toEqual([]);
      expect(res1.recommendedAccessories.soils).toHaveLength(1);

      const plantNoSoil = createMockProduct({
        productType: ProductType.PLANT,
        size: ProductSize.SMALL,
        soilType: null,
      });
      const potItem = createMockProduct({
        id: '30000000-0000-4000-8000-000000000013',
        productType: ProductType.POT,
      });
      const qb2 = createPublicProductQueryBuilderMock({ getOneResult: plantNoSoil });
      const potsQb = createPublicProductQueryBuilderMock({ getManyResult: [potItem] });
      const createQb2 = jest.fn().mockReturnValueOnce(qb2).mockReturnValueOnce(potsQb);

      const { service: service2 } = createProductsService({
        productRepository: { createQueryBuilder: createQb2 },
      });
      const res2 = await service2.findOnePublic(PRODUCT_ID);
      expect(createQb2).toHaveBeenCalledTimes(2);
      expect(res2.recommendedAccessories.pots).toHaveLength(1);
      expect(res2.recommendedAccessories.soils).toEqual([]);
    });

    it.each([ProductType.POT, ProductType.SOIL_FERTILIZER, ProductType.MEDICINE])(
      'nên trả recommendedAccessories: { pots: [], soils: [] } và chỉ query 1 lần khi productType=%s',
      async (productType) => {
        const nonPlant = createMockProduct({
          productType,
          images: undefined as unknown as ProductImage[],
        });
        const mainQb = createPublicProductQueryBuilderMock({ getOneResult: nonPlant });
        const createQueryBuilder = jest.fn().mockReturnValue(mainQb);
        const { service } = createProductsService({
          productRepository: { createQueryBuilder },
        });

        const result = await service.findOnePublic(PRODUCT_ID);

        expect(createQueryBuilder).toHaveBeenCalledTimes(1);
        expect(result.images).toEqual([]);
        expect(result.recommendedAccessories).toEqual({ pots: [], soils: [] });
      },
    );
  });

  describe('ProductsController metadata & delegation (T-111)', () => {
    it('nên gắn @Public() trên cả 2 routes (không lặp ở class), không gắn @Roles, dùng AppParseUUIDPipe cho :id và ủy quyền đúng tới ProductsService', async () => {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, ProductsController)).toBeUndefined();
      expect(Reflect.getMetadata(ROLES_KEY, ProductsController)).toBeUndefined();

      const findAllDesc = Object.getOwnPropertyDescriptor(ProductsController.prototype, 'findAll');
      const findOneDesc = Object.getOwnPropertyDescriptor(ProductsController.prototype, 'findOne');
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, findAllDesc?.value as object)).toBe(true);
      expect(Reflect.getMetadata(ROLES_KEY, findAllDesc?.value as object)).toBeUndefined();
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, findOneDesc?.value as object)).toBe(true);
      expect(Reflect.getMetadata(ROLES_KEY, findOneDesc?.value as object)).toBeUndefined();

      const routeArgs = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        ProductsController,
        'findOne',
      ) as Record<string, { pipes?: unknown[] }>;
      const paramPipes = Object.values(routeArgs).flatMap((arg) => arg.pipes ?? []);
      expect(paramPipes).toContain(AppParseUUIDPipe);

      const paginated = { data: [], meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 } };
      const detail = { id: PRODUCT_ID };
      const productsService = {
        findAllPublic: jest.fn().mockResolvedValue(paginated),
        findOnePublic: jest.fn().mockResolvedValue(detail),
      };
      const controller = new ProductsController(productsService as unknown as ProductsService);

      const query: PublicProductsQueryDto = {
        page: 1,
        limit: 20,
        sort: ProductSortOption.NEWEST,
      };
      expect(await controller.findAll(query)).toBe(paginated);
      expect(productsService.findAllPublic).toHaveBeenCalledWith(query);

      expect(await controller.findOne(PRODUCT_ID)).toBe(detail);
      expect(productsService.findOnePublic).toHaveBeenCalledWith(PRODUCT_ID);
    });
  });
});

describe('ProductsModule Recommendations (T-112)', () => {
  describe('RecommendPlantsDto validation (FR-014)', () => {
    const pipe = createGlobalValidationPipe();

    it.each([
      {
        lightRequirement: LightRequirement.LOW_LIGHT,
        hasPets: true,
        wateringIntervalDays: 1,
      },
      {
        lightRequirement: LightRequirement.MEDIUM_LIGHT,
        hasPets: false,
        wateringIntervalDays: 15,
      },
      {
        lightRequirement: LightRequirement.BRIGHT_LIGHT,
        hasPets: true,
        wateringIntervalDays: 30,
      },
    ])(
      'nên chấp nhận payload hợp lệ (light=$lightRequirement, hasPets=$hasPets, days=$wateringIntervalDays)',
      async (payload) => {
        const parsed = (await pipe.transform(payload, {
          type: 'body',
          metatype: RecommendPlantsDto,
        })) as RecommendPlantsDto;

        expect(parsed).toEqual(expect.objectContaining(payload));
      },
    );

    it.each([
      { label: 'thiếu toàn bộ trường', payload: {} },
      {
        label: 'lightRequirement sai enum',
        payload: { lightRequirement: 'FULL_SUN', hasPets: false, wateringIntervalDays: 5 },
      },
      {
        label: 'hasPets là chuỗi "true"',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: 'true',
          wateringIntervalDays: 5,
        },
      },
      {
        label: 'hasPets là số 1',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: 1,
          wateringIntervalDays: 5,
        },
      },
      {
        label: 'wateringIntervalDays = 0 (< 1)',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: 0,
        },
      },
      {
        label: 'wateringIntervalDays = -3',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: -3,
        },
      },
      {
        label: 'wateringIntervalDays = 31 (> 30)',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: 31,
        },
      },
      {
        label: 'wateringIntervalDays số thực 5.5',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: 5.5,
        },
      },
      {
        label: 'wateringIntervalDays chuỗi "5"',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: '5',
        },
      },
      {
        label: 'field ngoài whitelist (stock)',
        payload: {
          lightRequirement: LightRequirement.MEDIUM_LIGHT,
          hasPets: false,
          wateringIntervalDays: 5,
          stock: 99,
        },
      },
    ])(
      'nên từ chối payload không hợp lệ ($label) với 400 VALIDATION_ERROR',
      async ({ payload }) => {
        await expectAppError(
          () => pipe.transform(payload, { type: 'body', metatype: RecommendPlantsDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      },
    );
  });

  describe('ProductsService.recommendPlants (FR-014, BR-001, BR-010)', () => {
    interface RawThumbnailRow {
      productId: string;
      key: string;
    }

    function createRecommendImageQueryBuildersMock(rawImages: RawThumbnailRow[], ids: string[]) {
      const rankedImagesQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getQuery: jest.fn().mockReturnValue('SELECT ranked_images_subquery'),
        getParameters: jest.fn().mockReturnValue({ ids }),
      };
      const outerImagesQb = {
        select: jest.fn().mockReturnThis(),
        addSelect: jest.fn().mockReturnThis(),
        from: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        setParameters: jest.fn().mockReturnThis(),
        getRawMany: jest.fn().mockResolvedValue(rawImages),
      };
      const createImageQueryBuilder = jest
        .fn()
        .mockReturnValueOnce(rankedImagesQb)
        .mockReturnValueOnce(outerImagesQb);

      return { createImageQueryBuilder, rankedImagesQb, outerImagesQb };
    }

    it('nên truy vấn ứng viên PLANT khả dụng, stock > 0, lọc isPetFriendly = true khi hasPets = true, gọi rankPlants, tải ảnh đại diện bằng subquery và map đúng DTO', async () => {
      const candidate = createMockProduct({
        isPetFriendly: true,
        images: undefined as unknown as ProductImage[],
      });
      const qb = createPublicProductQueryBuilderMock({ getManyResult: [candidate] });
      const { createImageQueryBuilder, rankedImagesQb, outerImagesQb } =
        createRecommendImageQueryBuildersMock(
          [{ productId: candidate.id, key: IMAGE_KEY_1 }],
          [candidate.id],
        );
      const rankPlants = jest.fn().mockReturnValue([
        {
          plant: candidate,
          matchScore: 100,
          reasons: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
          warnings: [],
        },
      ]);
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        productImageRepository: { createQueryBuilder: createImageQueryBuilder },
        plantMatchScoringService: { rankPlants } as unknown as PlantMatchScoringService,
      });

      const dto: RecommendPlantsDto = {
        lightRequirement: LightRequirement.MEDIUM_LIGHT,
        hasPets: true,
        wateringIntervalDays: 5,
      };
      const result = await service.recommendPlants(dto);

      expect(qb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(qb.leftJoinAndSelect).not.toHaveBeenCalled();
      expect(qb.where).toHaveBeenCalledWith('product.isActive = :isActive', { isActive: true });
      expect(qb.andWhere).toHaveBeenCalledWith('category.isActive = :categoryActive', {
        categoryActive: true,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('product.productType = :productType', {
        productType: ProductType.PLANT,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('product.stock > 0');
      expect(qb.andWhere).toHaveBeenCalledWith('product.isPetFriendly = true');
      expect(rankPlants).toHaveBeenCalledWith([candidate], dto, RECOMMENDED_PLANTS_LIMIT);

      expect(createImageQueryBuilder).toHaveBeenCalledTimes(2);
      expect(createImageQueryBuilder).toHaveBeenNthCalledWith(1, 'pi');
      expect(createImageQueryBuilder).toHaveBeenNthCalledWith(2);

      expect(rankedImagesQb.select).toHaveBeenCalledWith('pi.product_id', 'product_id');
      expect(rankedImagesQb.addSelect).toHaveBeenCalledWith('pi.key', 'key');
      expect(rankedImagesQb.addSelect).toHaveBeenCalledWith(
        expect.stringContaining('ROW_NUMBER() OVER'),
        'row_number',
      );
      expect(rankedImagesQb.where).toHaveBeenCalledWith('pi.product_id IN (:...ids)', {
        ids: [candidate.id],
      });

      expect(outerImagesQb.select).toHaveBeenCalledWith('ranked.product_id', 'productId');
      expect(outerImagesQb.addSelect).toHaveBeenCalledWith('ranked.key', 'key');
      expect(outerImagesQb.from).toHaveBeenCalledWith('(SELECT ranked_images_subquery)', 'ranked');
      expect(outerImagesQb.where).toHaveBeenCalledWith('ranked.row_number = 1');
      expect(outerImagesQb.setParameters).toHaveBeenCalledWith({ ids: [candidate.id] });
      expect(outerImagesQb.getRawMany).toHaveBeenCalledTimes(1);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual(
        expect.objectContaining({
          id: candidate.id,
          name: candidate.name,
          wateringIntervalDays: candidate.wateringIntervalDays,
          thumbnailUrl: `http://localhost:3000/uploads/${IMAGE_KEY_1}`,
          matchScore: 100,
          reasons: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
          warnings: [],
        }),
      );
      expect(result[0]).not.toHaveProperty('isActive');
      expect(result[0]).not.toHaveProperty('searchText');
      expect(result[0]).not.toHaveProperty('updatedAt');
    });

    it('nên không lọc isPetFriendly = true khi hasPets = false, không query bảng ảnh và trả về [] khi không có ứng viên', async () => {
      const qb = createPublicProductQueryBuilderMock({ getManyResult: [] });
      const createImageQueryBuilder = jest.fn();
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        productImageRepository: { createQueryBuilder: createImageQueryBuilder },
      });

      const result = await service.recommendPlants({
        lightRequirement: LightRequirement.LOW_LIGHT,
        hasPets: false,
        wateringIntervalDays: 7,
      });

      expect(qb.andWhere).not.toHaveBeenCalledWith('product.isPetFriendly = true');
      expect(createImageQueryBuilder).not.toHaveBeenCalled();
      expect(result).toEqual([]);
    });

    it('nên gán thumbnailUrl cho cây có ảnh từ subquery và null cho cây không có ảnh', async () => {
      const plant1 = createMockProduct({
        id: '30000000-0000-4000-8000-000000000011',
        images: undefined as unknown as ProductImage[],
      });
      const plant2 = createMockProduct({
        id: '30000000-0000-4000-8000-000000000012',
        images: undefined as unknown as ProductImage[],
      });
      const ids = [plant1.id, plant2.id];
      const qb = createPublicProductQueryBuilderMock({ getManyResult: [plant1, plant2] });
      const { createImageQueryBuilder, rankedImagesQb } = createRecommendImageQueryBuildersMock(
        [{ productId: plant1.id, key: IMAGE_KEY_2 }],
        ids,
      );
      const rankPlants = jest.fn().mockReturnValue([
        {
          plant: plant1,
          matchScore: 100,
          reasons: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
          warnings: [],
        },
        {
          plant: plant2,
          matchScore: 80,
          reasons: ['Phù hợp ánh sáng', 'Chu kỳ tưới tương đối phù hợp'],
          warnings: [],
        },
      ]);
      const { service } = createProductsService({
        productRepository: { createQueryBuilder: jest.fn().mockReturnValue(qb) },
        productImageRepository: { createQueryBuilder: createImageQueryBuilder },
        plantMatchScoringService: { rankPlants } as unknown as PlantMatchScoringService,
      });

      const result = await service.recommendPlants({
        lightRequirement: LightRequirement.MEDIUM_LIGHT,
        hasPets: false,
        wateringIntervalDays: 5,
      });

      expect(rankedImagesQb.where).toHaveBeenCalledWith('pi.product_id IN (:...ids)', { ids });
      expect(result).toHaveLength(2);
      expect(result[0].thumbnailUrl).toBe(`http://localhost:3000/uploads/${IMAGE_KEY_2}`);
      expect(result[1].thumbnailUrl).toBeNull();
    });
  });

  describe('ProductsController.recommend metadata & delegation (T-112)', () => {
    it('nên gắn @Public() và @HttpCode(200) trên POST /products/recommend, không gắn @Roles, và ủy quyền đúng tới ProductsService.recommendPlants', async () => {
      const recommendDesc = Object.getOwnPropertyDescriptor(
        ProductsController.prototype,
        'recommend',
      );
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, recommendDesc?.value as object)).toBe(true);
      expect(Reflect.getMetadata(ROLES_KEY, recommendDesc?.value as object)).toBeUndefined();
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, recommendDesc?.value as object)).toBe(
        HttpStatus.OK,
      );

      const expected = [{ id: PRODUCT_ID, matchScore: 100 }];
      const productsService = {
        recommendPlants: jest.fn().mockResolvedValue(expected),
      };
      const controller = new ProductsController(productsService as unknown as ProductsService);
      const dto: RecommendPlantsDto = {
        lightRequirement: LightRequirement.BRIGHT_LIGHT,
        hasPets: false,
        wateringIntervalDays: 4,
      };

      expect(await controller.recommend(dto)).toBe(expected);
      expect(productsService.recommendPlants).toHaveBeenCalledWith(dto);
    });
  });
});
