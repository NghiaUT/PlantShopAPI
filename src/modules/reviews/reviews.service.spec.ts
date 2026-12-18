import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { GUARDS_METADATA, PATH_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  getMetadataArgsStorage,
  QueryFailedError,
  type DataSource,
  type EntityManager,
  type FindOneOptions,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  OrderStatus,
  PG_ENUM_NAMES,
  ReviewStatus,
  ReviewTag,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { OrderItem } from '../orders/entities/order-item.entity';
import { type Order } from '../orders/entities/order.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { AdminReviewsController } from './admin-reviews.controller';
import { AdminReviewsQueryDto } from './dto/admin-reviews-query.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import { UpdateReviewStatusDto } from './dto/update-review-status.dto';
import { Review } from './entities/review.entity';
import { ProductReviewsController } from './product-reviews.controller';
import { REVIEW_COMMENT_MAX_LENGTH } from './reviews.constants';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const OTHER_USER_ID = '10000000-0000-4000-8000-000000000002';
const PRODUCT_ID = '30000000-0000-4000-8000-000000000001';
const ORDER_ID = '50000000-0000-4000-8000-000000000001';
const ORDER_ITEM_ID_1 = '60000000-0000-4000-8000-000000000001';
const ORDER_ITEM_ID_2 = '60000000-0000-4000-8000-000000000002';
const REVIEW_ID = '70000000-0000-4000-8000-000000000001';

const NOW = new Date('2026-12-16T03:00:00.000Z');
const UPDATED_AT = new Date('2026-12-16T04:00:00.000Z');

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

function createMockUser(overrides: Partial<User> = {}): User {
  return {
    id: USER_ID,
    email: 'customer@plantshop.local',
    passwordHash: 'hashed-password',
    fullName: 'Nguyễn Văn A',
    role: UserRole.CUSTOMER,
    greenPoints: 0,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function createMockOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID,
    userId: USER_ID,
    orderStatus: OrderStatus.DELIVERED,
    ...overrides,
  } as Order;
}

function createMockOrderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: ORDER_ITEM_ID_1,
    orderId: ORDER_ID,
    order: createMockOrder(),
    productId: PRODUCT_ID,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as OrderItem;
}

function createMockProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: PRODUCT_ID,
    name: 'Cây Trầu Bà Lá Xẻ',
    isActive: true,
    avgRating: 0,
    ratingCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  } as Product;
}

function createMockReview(overrides: Partial<Review> = {}): Review {
  return {
    id: REVIEW_ID,
    userId: USER_ID,
    user: createMockUser(),
    productId: PRODUCT_ID,
    product: createMockProduct(),
    orderItemId: ORDER_ITEM_ID_1,
    orderItem: createMockOrderItem(),
    rating: 5,
    comment: 'Cây khỏe, đóng gói cẩn thận.',
    tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
    status: ReviewStatus.VISIBLE,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

interface RawReviewRow {
  id: string;
  user_id: string;
  product_id: string;
  order_item_id: string;
  rating: number;
  comment: string | null;
  tags: ReviewTag[];
  status: ReviewStatus;
  created_at: Date;
  updated_at: Date;
}

function createRawReviewRow(overrides: Partial<RawReviewRow> = {}): RawReviewRow {
  return {
    id: REVIEW_ID,
    user_id: USER_ID,
    product_id: PRODUCT_ID,
    order_item_id: ORDER_ITEM_ID_1,
    rating: 5,
    comment: 'Cây khỏe, đóng gói cẩn thận.',
    tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
    status: ReviewStatus.HIDDEN,
    created_at: NOW,
    updated_at: UPDATED_AT,
    ...overrides,
  };
}

interface WhereClauseRecord {
  clause: string;
  params?: Record<string, unknown>;
}

interface MockQueryBuilder<T> {
  effectiveWheres: WhereClauseRecord[];
  innerJoin: jest.Mock;
  addSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  getOne: jest.Mock<Promise<T | null>, []>;
  getExists: jest.Mock<Promise<boolean>>;
  getManyAndCount: jest.Mock<Promise<[T[], number]>, []>;
}

function createMockQueryBuilder<T>(result: {
  one?: T | null;
  exists?: boolean;
  manyAndCount?: [T[], number];
}): MockQueryBuilder<T> {
  const effectiveWheres: WhereClauseRecord[] = [];
  const qb: MockQueryBuilder<T> = {
    effectiveWheres,
    innerJoin: jest.fn(),
    addSelect: jest.fn(),
    where: jest.fn((clause: string, params?: Record<string, unknown>) => {
      effectiveWheres.length = 0;
      effectiveWheres.push({ clause, params });
      return qb;
    }),
    andWhere: jest.fn((clause: string, params?: Record<string, unknown>) => {
      effectiveWheres.push({ clause, params });
      return qb;
    }),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    skip: jest.fn(),
    take: jest.fn(),
    getOne: jest.fn<Promise<T | null>, []>().mockResolvedValue(result.one ?? null),
    getExists: jest.fn<Promise<boolean>, []>().mockResolvedValue(result.exists ?? false),
    getManyAndCount: jest
      .fn<Promise<[T[], number]>, []>()
      .mockResolvedValue(result.manyAndCount ?? [[], 0]),
  };
  qb.innerJoin.mockReturnValue(qb);
  qb.addSelect.mockReturnValue(qb);
  qb.orderBy.mockReturnValue(qb);
  qb.addOrderBy.mockReturnValue(qb);
  qb.skip.mockReturnValue(qb);
  qb.take.mockReturnValue(qb);
  return qb;
}

function createServiceHarness(options?: {
  productQb?: ReturnType<typeof createMockQueryBuilder<Product>>;
  reviewQb?: ReturnType<typeof createMockQueryBuilder<Review>>;
  orderItemData?: OrderItem | null;
  productData?: Product | null;
  existingReview?: Review | null;
  reviewById?: Review | null;
  saveImpl?: jest.Mock;
  queryImpl?: jest.Mock;
  updateImpl?: jest.Mock;
}) {
  const productQb = options?.productQb ?? createMockQueryBuilder<Product>({ one: null });
  const reviewQb = options?.reviewQb ?? createMockQueryBuilder<Review>({ manyAndCount: [[], 0] });

  const reviewCreateQueryBuilder = jest.fn().mockReturnValue(reviewQb);
  const reviewRepository = {
    createQueryBuilder: reviewCreateQueryBuilder,
  } as unknown as Repository<Review>;

  const productRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(productQb),
  } as unknown as Repository<Product>;

  const orderItemFindOne = jest.fn(async (findOpts?: FindOneOptions<OrderItem>) => {
    const item = options?.orderItemData ?? null;
    if (!item) return null;

    const where = findOpts?.where as { id?: string; order?: { userId?: string } } | undefined;

    if (where?.id && item.id !== where.id) return null;
    if (where?.order?.userId && item.order?.userId !== where.order.userId) return null;

    return Promise.resolve(item);
  });

  const txOrderItemRepo = {
    findOne: orderItemFindOne,
  };

  const txProductRepo = {
    findOne: jest.fn().mockResolvedValue(options?.productData ?? createMockProduct()),
  };

  const txReviewSave =
    options?.saveImpl ??
    jest.fn(async (entity: Partial<Review>) => Promise.resolve(createMockReview(entity)));

  const txReviewFindOneBy = jest.fn().mockResolvedValue(options?.existingReview ?? null);
  const txReviewFindOne = jest.fn().mockResolvedValue(options?.reviewById ?? null);

  const txReviewRepo = {
    findOneBy: txReviewFindOneBy,
    findOne: txReviewFindOne,
    save: txReviewSave,
  };

  const managerQuery =
    options?.queryImpl ?? jest.fn().mockResolvedValue([{ rating_count: '1', avg_rating: '5' }]);

  const managerUpdate = options?.updateImpl ?? jest.fn().mockResolvedValue({ affected: 1 });

  const manager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === OrderItem) return txOrderItemRepo;
      if (entity === Product) return txProductRepo;
      if (entity === Review) return txReviewRepo;
      throw new Error(`Unexpected entity requested in mock manager: ${String(entity)}`);
    }),
    query: managerQuery,
    update: managerUpdate,
  } as unknown as EntityManager;

  const transaction = jest.fn(
    async <T>(callback: (entityManager: EntityManager) => Promise<T>): Promise<T> =>
      callback(manager),
  );

  const dataSource = {
    transaction,
  } as unknown as DataSource;

  const service = new ReviewsService(reviewRepository, productRepository, dataSource);

  return {
    service,
    reviewRepository,
    reviewCreateQueryBuilder,
    productRepository,
    productQb,
    reviewQb,
    dataSource,
    transaction,
    manager,
    managerQuery,
    managerUpdate,
    txOrderItemRepo,
    txProductRepo,
    txReviewRepo,
    txReviewSave,
    txReviewFindOneBy,
    txReviewFindOne,
  };
}

describe('ReviewsModule (T-202)', () => {
  describe('Review entity & DTOs validation', () => {
    it('nên ánh xạ đúng bảng reviews, unique order_item_id, constraints và enum ReviewStatus', () => {
      const storage = getMetadataArgsStorage();
      const table = storage.tables.find((t) => t.target === Review);
      expect(table?.name).toBe('reviews');

      const columns = storage.columns.filter((c) => c.target === Review);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('userId')?.options.type).toBe('uuid');
      expect(columnMap.get('productId')?.options.type).toBe('uuid');
      expect(columnMap.get('orderItemId')?.options.type).toBe('uuid');
      expect(columnMap.get('orderItemId')?.options.unique).toBe(true);
      expect(columnMap.get('rating')?.options.type).toBe('integer');
      expect(columnMap.get('comment')?.options.type).toBe('varchar');
      expect(columnMap.get('comment')?.options.length).toBe(REVIEW_COMMENT_MAX_LENGTH);
      expect(columnMap.get('comment')?.options.nullable).toBe(true);
      expect(columnMap.get('tags')?.options.type).toBe('jsonb');
      expect(columnMap.get('status')?.options.type).toBe('enum');
      expect(columnMap.get('status')?.options.enumName).toBe(PG_ENUM_NAMES.REVIEW_STATUS);
      expect(columnMap.get('status')?.options.default).toBe(ReviewStatus.VISIBLE);

      const relations = storage.relations.filter((r) => r.target === Review);
      const relationMap = new Map(relations.map((r) => [r.propertyName, r]));

      expect(relationMap.get('user')?.options.onDelete).toBe('RESTRICT');
      expect(relationMap.get('product')?.options.onDelete).toBe('RESTRICT');
      expect(relationMap.get('orderItem')?.options.onDelete).toBe('RESTRICT');
    });

    it('nên chấp nhận CreateReviewDto hợp lệ với rating 1..5, tags 0..4 duy nhất và comment', () => {
      const fullDto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
        comment: 'Cây xanh tốt',
      });
      expect(validateSync(fullDto)).toHaveLength(0);

      const minimalDto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 1,
      });
      expect(validateSync(minimalDto)).toHaveLength(0);
    });

    it.each([
      { name: 'rating = 0', rating: 0 },
      { name: 'rating = 6', rating: 6 },
      { name: 'rating = 3.5 (không nguyên)', rating: 3.5 },
      { name: 'rating = "5" (chuỗi)', rating: '5' },
      { name: 'rating = -1 (âm)', rating: -1 },
    ])('nên từ chối CreateReviewDto khi $name (BR-012)', ({ rating }) => {
      const dto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating,
      });
      const errors = validateSync(dto);
      expect(errors.some((e) => e.property === 'rating')).toBe(true);
    });

    it.each([
      {
        name: 'quá 4 phần tử',
        tags: [
          ReviewTag.PACKAGING_SAFE,
          ReviewTag.HEALTHY_ROOTS,
          ReviewTag.MATCHES_PHOTO,
          ReviewTag.FAST_DELIVERY,
          ReviewTag.PACKAGING_SAFE,
        ],
      },
      {
        name: 'trùng lặp phần tử',
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.PACKAGING_SAFE],
      },
      {
        name: 'ngoài enum ReviewTag',
        tags: ['INVALID_TAG'],
      },
    ])('nên từ chối CreateReviewDto khi tags $name (BR-012)', ({ tags }) => {
      const dto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        tags,
      });
      const errors = validateSync(dto);
      expect(errors.some((e) => e.property === 'tags')).toBe(true);
    });

    it('nên trim comment và từ chối khi comment vượt quá 1000 ký tự (BR-012)', () => {
      const trimmedDto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 4,
        comment: '  Đóng gói kỹ  ',
      });
      expect(trimmedDto.comment).toBe('Đóng gói kỹ');
      expect(validateSync(trimmedDto)).toHaveLength(0);

      const maxLenDto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 4,
        comment: 'a'.repeat(REVIEW_COMMENT_MAX_LENGTH),
      });
      expect(validateSync(maxLenDto)).toHaveLength(0);

      const tooLongDto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 4,
        comment: 'a'.repeat(REVIEW_COMMENT_MAX_LENGTH + 1),
      });
      const errors = validateSync(tooLongDto);
      expect(errors.some((e) => e.property === 'comment')).toBe(true);
    });

    it('nên chặn mass assignment khi client gửi productId trong CreateReviewDto (BR-012)', async () => {
      const pipe = createGlobalValidationPipe();
      await expectAppError(
        () =>
          pipe.transform(
            {
              orderItemId: ORDER_ITEM_ID_1,
              rating: 5,
              productId: PRODUCT_ID,
            },
            { type: 'body', metatype: CreateReviewDto },
          ),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên validate AdminReviewsQueryDto với status, productId UUID và phân trang (FR-026)', () => {
      const defaultDto = plainToInstance(AdminReviewsQueryDto, {});
      expect(defaultDto.page).toBe(1);
      expect(defaultDto.limit).toBe(20);
      expect(validateSync(defaultDto)).toHaveLength(0);

      const filteredDto = plainToInstance(AdminReviewsQueryDto, {
        status: ReviewStatus.HIDDEN,
        productId: PRODUCT_ID,
        page: '2',
        limit: '10',
      });
      expect(validateSync(filteredDto)).toHaveLength(0);

      const invalidDto = plainToInstance(AdminReviewsQueryDto, {
        status: 'DELETED',
        productId: 'not-a-uuid',
      });
      const errors = validateSync(invalidDto);
      expect(errors.some((e) => e.property === 'status')).toBe(true);
      expect(errors.some((e) => e.property === 'productId')).toBe(true);
    });

    it('nên validate UpdateReviewStatusDto chỉ nhận VISIBLE hoặc HIDDEN (FR-026)', () => {
      expect(
        validateSync(plainToInstance(UpdateReviewStatusDto, { status: ReviewStatus.VISIBLE })),
      ).toHaveLength(0);
      expect(
        validateSync(plainToInstance(UpdateReviewStatusDto, { status: ReviewStatus.HIDDEN })),
      ).toHaveLength(0);

      const invalidDto = plainToInstance(UpdateReviewStatusDto, { status: 'PENDING' });
      expect(validateSync(invalidDto).some((e) => e.property === 'status')).toBe(true);

      const emptyDto = plainToInstance(UpdateReviewStatusDto, {});
      expect(validateSync(emptyDto).some((e) => e.property === 'status')).toBe(true);
    });
  });

  describe('ReviewsService.findPublicByProduct', () => {
    it('nên chỉ trả review VISIBLE sắp xếp createdAt DESC, id DESC, chỉ lộ fullName và meta phân trang đúng (FR-024, BR-014, NFR-004)', async () => {
      const review = createMockReview({
        user: createMockUser({
          fullName: 'Trần Thị B',
          email: 'secret@plantshop.local',
          passwordHash: 'secret-hash',
        }),
      });
      const productQb = createMockQueryBuilder<Product>({ exists: true });
      const reviewQb = createMockQueryBuilder<Review>({ manyAndCount: [[review], 15] });
      const { service } = createServiceHarness({ productQb, reviewQb });

      const query = plainToInstance(PaginationQueryDto, { page: 2, limit: 5 });
      const result = await service.findPublicByProduct(PRODUCT_ID, query);

      expect(productQb.innerJoin).toHaveBeenCalledWith('product.category', 'category');
      expect(productQb.getExists).toHaveBeenCalledTimes(1);
      expect(productQb.effectiveWheres).toEqual([
        { clause: 'product.id = :productId', params: { productId: PRODUCT_ID } },
        { clause: 'product.isActive = true', params: undefined },
        { clause: 'category.isActive = true', params: undefined },
      ]);

      expect(reviewQb.innerJoin).toHaveBeenCalledWith('review.user', 'user');
      expect(reviewQb.addSelect).toHaveBeenCalledWith(['user.id', 'user.fullName']);
      expect(reviewQb.effectiveWheres).toEqual([
        { clause: 'review.productId = :productId', params: { productId: PRODUCT_ID } },
        { clause: 'review.status = :status', params: { status: ReviewStatus.VISIBLE } },
      ]);
      expect(reviewQb.orderBy).toHaveBeenCalledWith('review.createdAt', 'DESC');
      expect(reviewQb.addOrderBy).toHaveBeenCalledWith('review.id', 'DESC');
      expect(reviewQb.skip).toHaveBeenCalledWith(5);
      expect(reviewQb.take).toHaveBeenCalledWith(5);

      expect(result.meta).toEqual({
        page: 2,
        limit: 5,
        totalItems: 15,
        totalPages: 3,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toEqual({
        id: REVIEW_ID,
        productId: PRODUCT_ID,
        rating: 5,
        comment: 'Cây khỏe, đóng gói cẩn thận.',
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
        author: { fullName: 'Trần Thị B' },
        createdAt: NOW,
      });
      expect('email' in result.data[0].author).toBe(false);
      expect('passwordHash' in result.data[0].author).toBe(false);
      expect('userId' in result.data[0]).toBe(false);
    });

    it('nên ném 404 NOT_FOUND khi sản phẩm không tồn tại hoặc không khả dụng (BR-001, FR-024, BR-014)', async () => {
      const productQb = createMockQueryBuilder<Product>({ exists: false });
      const { service, reviewCreateQueryBuilder } = createServiceHarness({ productQb });

      const query = plainToInstance(PaginationQueryDto, { page: 1, limit: 10 });
      await expectAppError(
        () => service.findPublicByProduct(PRODUCT_ID, query),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      expect(reviewCreateQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('ReviewsService.create', () => {
    it('nên tạo review với status VISIBLE, khóa products FOR UPDATE, lấy productId từ orderItem và tính lại avgRating 2 chữ số + ratingCount (FR-025, BR-012, BR-013, NFR-010)', async () => {
      const orderItem = createMockOrderItem({
        id: ORDER_ITEM_ID_1,
        productId: PRODUCT_ID,
        order: createMockOrder({ userId: USER_ID, orderStatus: OrderStatus.DELIVERED }),
      });
      const queryImpl = jest.fn().mockImplementation((sql: string) => {
        expect(sql).toContain('ROUND(COALESCE(AVG("rating"), 0), 2)::float8 AS avg_rating');
        return Promise.resolve([{ rating_count: '3', avg_rating: '4.67' }]);
      });
      const { service, txProductRepo, txReviewRepo, txReviewSave, managerUpdate } =
        createServiceHarness({
          orderItemData: orderItem,
          queryImpl,
        });

      const dto: CreateReviewDto = {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        tags: [ReviewTag.PACKAGING_SAFE],
        comment: 'Rất hài lòng',
      };
      const result = await service.create(USER_ID, dto);

      expect(txProductRepo.findOne).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txReviewRepo.findOneBy).not.toHaveBeenCalled();
      expect(txReviewSave).toHaveBeenCalledWith({
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        tags: [ReviewTag.PACKAGING_SAFE],
        comment: 'Rất hài lòng',
        status: ReviewStatus.VISIBLE,
      });
      expect(managerUpdate).toHaveBeenCalledWith(Product, PRODUCT_ID, {
        avgRating: 4.67,
        ratingCount: 3,
      });
      expect(result).toEqual({
        id: REVIEW_ID,
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        comment: 'Rất hài lòng',
        tags: [ReviewTag.PACKAGING_SAFE],
        status: ReviewStatus.VISIBLE,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    it('nên cho phép đánh giá 2 lần khi mua cùng 1 sản phẩm ở 2 đơn DELIVERED khác nhau (BR-012)', async () => {
      const firstItem = createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID });
      const secondItem = createMockOrderItem({
        id: ORDER_ITEM_ID_2,
        orderId: '50000000-0000-4000-8000-000000000002',
        productId: PRODUCT_ID,
        order: createMockOrder({
          id: '50000000-0000-4000-8000-000000000002',
          userId: USER_ID,
          orderStatus: OrderStatus.DELIVERED,
        }),
      });

      const firstHarness = createServiceHarness({ orderItemData: firstItem });
      const secondHarness = createServiceHarness({ orderItemData: secondItem });

      const firstResult = await firstHarness.service.create(USER_ID, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
      });
      const secondResult = await secondHarness.service.create(USER_ID, {
        orderItemId: ORDER_ITEM_ID_2,
        rating: 4,
      });

      expect(firstResult.orderItemId).toBe(ORDER_ITEM_ID_1);
      expect(secondResult.orderItemId).toBe(ORDER_ITEM_ID_2);
      expect(firstResult.productId).toBe(PRODUCT_ID);
      expect(secondResult.productId).toBe(PRODUCT_ID);
    });

    it('tạo review với comment là null khi client gửi lên chuỗi rỗng', async () => {
      const { service, txReviewSave } = createServiceHarness({
        orderItemData: createMockOrderItem(),
      });

      const dto = plainToInstance(CreateReviewDto, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        tags: [],
        comment: '   ',
      });
      const result = await service.create(USER_ID, dto);

      expect(txReviewSave).toHaveBeenCalledWith(
        expect.objectContaining({
          tags: [],
          comment: null,
          status: ReviewStatus.VISIBLE,
        }),
      );
      expect(result.tags).toEqual([]);
      expect(result.comment).toBeNull();
    });

    it('nên mặc định tags = [] và comment = null khi client không truyền (BR-012)', async () => {
      const { service, txReviewSave } = createServiceHarness({
        orderItemData: createMockOrderItem(),
      });

      const result = await service.create(USER_ID, {
        orderItemId: ORDER_ITEM_ID_1,
        rating: 4,
      });

      expect(txReviewSave).toHaveBeenCalledWith(
        expect.objectContaining({
          tags: [],
          comment: null,
          status: ReviewStatus.VISIBLE,
        }),
      );
      expect(result.tags).toEqual([]);
      expect(result.comment).toBeNull();
    });

    it('nên ném 404 ORDER_ITEM_NOT_FOUND khi orderItemId không tồn tại (BR-012)', async () => {
      const { service, txProductRepo } = createServiceHarness({ orderItemData: null });

      await expectAppError(
        () =>
          service.create(USER_ID, {
            orderItemId: ORDER_ITEM_ID_1,
            rating: 5,
          }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.ORDER_ITEM_NOT_FOUND,
      );

      expect(txProductRepo.findOne).not.toHaveBeenCalled();
    });

    it('nên ném 404 ORDER_ITEM_NOT_FOUND (không phải 403) khi orderItemId thuộc user khác (BR-012, ADR-008, NFR-004)', async () => {
      const otherUserOrderItem = createMockOrderItem({
        id: ORDER_ITEM_ID_1,
        order: createMockOrder({ userId: OTHER_USER_ID, orderStatus: OrderStatus.DELIVERED }),
      });
      const { service, txProductRepo, txReviewSave } = createServiceHarness({
        orderItemData: otherUserOrderItem,
      });

      await expectAppError(
        () =>
          service.create(USER_ID, {
            orderItemId: ORDER_ITEM_ID_1,
            rating: 5,
          }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.ORDER_ITEM_NOT_FOUND,
      );

      expect(txProductRepo.findOne).not.toHaveBeenCalled();
      expect(txReviewSave).not.toHaveBeenCalled();
    });

    it.each([
      OrderStatus.PENDING,
      OrderStatus.CONFIRMED,
      OrderStatus.SHIPPING,
      OrderStatus.CANCELLED,
    ])('nên ném 409 ORDER_NOT_DELIVERED khi đơn ở trạng thái %s (BR-012)', async (orderStatus) => {
      const { service, txProductRepo, txReviewSave } = createServiceHarness({
        orderItemData: createMockOrderItem({
          order: createMockOrder({ userId: USER_ID, orderStatus }),
        }),
      });

      await expectAppError(
        () =>
          service.create(USER_ID, {
            orderItemId: ORDER_ITEM_ID_1,
            rating: 5,
          }),
        HttpStatus.CONFLICT,
        ERROR_CODES.ORDER_NOT_DELIVERED,
      );

      expect(txProductRepo.findOne).not.toHaveBeenCalled();
      expect(txReviewSave).not.toHaveBeenCalled();
    });

    it('nên bắt lỗi PG 23505 (uq_reviews_order_item_id) và ném 409 REVIEW_ALREADY_EXISTS khi orderItemId đã được đánh giá hoặc tạo trùng đồng thời (BR-012, NFR-010)', async () => {
      const pgUniqueError = new QueryFailedError(
        'INSERT INTO "reviews" ...',
        [],
        Object.assign(new Error('duplicate key value violates unique constraint'), {
          code: '23505',
        }),
      );
      const saveImpl = jest.fn().mockRejectedValueOnce(pgUniqueError);
      const { service, txReviewRepo, managerUpdate } = createServiceHarness({
        orderItemData: createMockOrderItem(),
        saveImpl,
      });

      await expectAppError(
        () =>
          service.create(USER_ID, {
            orderItemId: ORDER_ITEM_ID_1,
            rating: 5,
          }),
        HttpStatus.CONFLICT,
        ERROR_CODES.REVIEW_ALREADY_EXISTS,
      );

      expect(txReviewRepo.findOneBy).not.toHaveBeenCalled();
      expect(managerUpdate).not.toHaveBeenCalled();
    });

    it('nên ném tiếp lỗi DB bất ngờ không phải mã 23505 khi lưu review', async () => {
      const dbError = new Error('connection terminated unexpectedly');
      const saveImpl = jest.fn().mockRejectedValueOnce(dbError);
      const { service } = createServiceHarness({
        orderItemData: createMockOrderItem(),
        saveImpl,
      });

      await expect(
        service.create(USER_ID, {
          orderItemId: ORDER_ITEM_ID_1,
          rating: 5,
        }),
      ).rejects.toThrow(dbError);
    });
  });

  describe('ReviewsService.findAllAdmin', () => {
    it('nên trả cả review VISIBLE và HIDDEN sắp xếp createdAt DESC kèm meta và không lộ email/passwordHash (FR-026, NFR-004)', async () => {
      const visibleReview = createMockReview({ status: ReviewStatus.VISIBLE });
      const hiddenReview = createMockReview({
        id: '70000000-0000-4000-8000-000000000002',
        status: ReviewStatus.HIDDEN,
      });
      const reviewQb = createMockQueryBuilder<Review>({
        manyAndCount: [[visibleReview, hiddenReview], 2],
      });
      const { service } = createServiceHarness({ reviewQb });

      const query = plainToInstance(AdminReviewsQueryDto, { page: 1, limit: 20 });
      const result = await service.findAllAdmin(query);

      expect(reviewQb.innerJoin).toHaveBeenCalledWith('review.user', 'user');
      expect(reviewQb.addSelect).toHaveBeenCalledWith(['user.id', 'user.fullName']);
      expect(reviewQb.effectiveWheres).toEqual([]);
      expect(reviewQb.orderBy).toHaveBeenCalledWith('review.createdAt', 'DESC');
      expect(reviewQb.addOrderBy).toHaveBeenCalledWith('review.id', 'DESC');
      expect(reviewQb.skip).toHaveBeenCalledWith(0);
      expect(reviewQb.take).toHaveBeenCalledWith(20);
      expect(result.meta).toEqual({ page: 1, limit: 20, totalItems: 2, totalPages: 1 });
      expect(result.data).toHaveLength(2);
      expect(result.data[0].author).toEqual({ fullName: 'Nguyễn Văn A' });
      expect('email' in result.data[0].author).toBe(false);
      expect('passwordHash' in result.data[0].author).toBe(false);
    });

    it('nên lọc riêng lẻ theo status hoặc theo productId khi truyền 1 filter (FR-026)', async () => {
      const statusQb = createMockQueryBuilder<Review>({ manyAndCount: [[], 0] });
      const statusHarness = createServiceHarness({ reviewQb: statusQb });
      await statusHarness.service.findAllAdmin(
        plainToInstance(AdminReviewsQueryDto, { status: ReviewStatus.HIDDEN }),
      );
      expect(statusQb.effectiveWheres).toEqual([
        { clause: 'review.status = :status', params: { status: ReviewStatus.HIDDEN } },
      ]);

      const productQb = createMockQueryBuilder<Review>({ manyAndCount: [[], 0] });
      const productHarness = createServiceHarness({ reviewQb: productQb });
      await productHarness.service.findAllAdmin(
        plainToInstance(AdminReviewsQueryDto, { productId: PRODUCT_ID }),
      );
      expect(productQb.effectiveWheres).toEqual([
        { clause: 'review.productId = :productId', params: { productId: PRODUCT_ID } },
      ]);
    });

    it('nên kết hợp đồng thời cả hai filter status và productId mà không ghi đè nhau (FR-026)', async () => {
      const reviewQb = createMockQueryBuilder<Review>({ manyAndCount: [[], 0] });
      const { service } = createServiceHarness({ reviewQb });

      await service.findAllAdmin(
        plainToInstance(AdminReviewsQueryDto, {
          status: ReviewStatus.HIDDEN,
          productId: PRODUCT_ID,
        }),
      );

      expect(reviewQb.effectiveWheres).toHaveLength(2);
      expect(reviewQb.effectiveWheres).toEqual(
        expect.arrayContaining([
          { clause: 'review.status = :status', params: { status: ReviewStatus.HIDDEN } },
          { clause: 'review.productId = :productId', params: { productId: PRODUCT_ID } },
        ]),
      );
    });
  });

  describe('ReviewsService.updateStatusByAdmin', () => {
    it('nên ném 404 NOT_FOUND khi review không tồn tại (FR-026)', async () => {
      const { service, txProductRepo } = createServiceHarness({ reviewById: null });

      await expectAppError(
        () => service.updateStatusByAdmin(REVIEW_ID, { status: ReviewStatus.HIDDEN }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      expect(txProductRepo.findOne).not.toHaveBeenCalled();
    });

    it('nên idempotent trả 200 và KHÔNG khóa/tính lại rating khi đổi sang cùng trạng thái hiện tại (BR-013, NFR-013)', async () => {
      const existing = createMockReview({ status: ReviewStatus.VISIBLE });
      const { service, txProductRepo, managerQuery, managerUpdate } = createServiceHarness({
        reviewById: existing,
      });

      const result = await service.updateStatusByAdmin(REVIEW_ID, { status: ReviewStatus.VISIBLE });

      expect(txProductRepo.findOne).not.toHaveBeenCalled();
      expect(managerQuery).not.toHaveBeenCalled();
      expect(managerUpdate).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: REVIEW_ID,
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        comment: 'Cây khỏe, đóng gói cẩn thận.',
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
        status: ReviewStatus.VISIBLE,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });

    it('nên chuyển VISIBLE -> HIDDEN, khóa products FOR UPDATE, tính lại rating về 0 và trả đầy đủ ReviewResponseDto camelCase (BR-013, NFR-010)', async () => {
      const existing = createMockReview({ status: ReviewStatus.VISIBLE });
      const rawUpdatedRow = createRawReviewRow({ status: ReviewStatus.HIDDEN });
      const camelUpdatedRow = createMockReview({
        status: ReviewStatus.HIDDEN,
        updatedAt: UPDATED_AT,
      });
      const queryImpl = jest
        .fn()
        .mockImplementationOnce((sql: string) => {
          const hasCamelAliases = [
            'AS "userId"',
            'AS "productId"',
            'AS "orderItemId"',
            'AS "createdAt"',
            'AS "updatedAt"',
          ].every((alias) => sql.includes(alias));
          return Promise.resolve([[hasCamelAliases ? camelUpdatedRow : rawUpdatedRow], 1]);
        })
        .mockResolvedValueOnce([{ rating_count: '0', avg_rating: '0' }]);

      const { service, txProductRepo, managerUpdate } = createServiceHarness({
        reviewById: existing,
        queryImpl,
      });

      const result = await service.updateStatusByAdmin(REVIEW_ID, { status: ReviewStatus.HIDDEN });

      expect(txProductRepo.findOne).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(managerUpdate).toHaveBeenCalledWith(Product, PRODUCT_ID, {
        avgRating: 0,
        ratingCount: 0,
      });
      expect(result).toEqual({
        id: REVIEW_ID,
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        comment: 'Cây khỏe, đóng gói cẩn thận.',
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
        status: ReviewStatus.HIDDEN,
        createdAt: NOW,
        updatedAt: UPDATED_AT,
      });
    });

    it('nên chuyển HIDDEN -> VISIBLE, khóa products FOR UPDATE, tính lại avgRating làm tròn 2 chữ số và trả ReviewResponseDto camelCase (BR-013, NFR-010)', async () => {
      const existing = createMockReview({ status: ReviewStatus.HIDDEN });
      const rawUpdatedRow = createRawReviewRow({ status: ReviewStatus.VISIBLE });
      const camelUpdatedRow = createMockReview({
        status: ReviewStatus.VISIBLE,
        updatedAt: UPDATED_AT,
      });
      const queryImpl = jest
        .fn()
        .mockImplementationOnce((sql: string) => {
          const hasCamelAliases = [
            'AS "userId"',
            'AS "productId"',
            'AS "orderItemId"',
            'AS "createdAt"',
            'AS "updatedAt"',
          ].every((alias) => sql.includes(alias));
          return Promise.resolve([[hasCamelAliases ? camelUpdatedRow : rawUpdatedRow], 1]);
        })
        .mockImplementationOnce((sql: string) => {
          expect(sql).toContain('ROUND(COALESCE(AVG("rating"), 0), 2)::float8 AS avg_rating');
          return Promise.resolve([{ rating_count: '3', avg_rating: '4.33' }]);
        });

      const { service, txProductRepo, managerUpdate } = createServiceHarness({
        reviewById: existing,
        queryImpl,
      });

      const result = await service.updateStatusByAdmin(REVIEW_ID, { status: ReviewStatus.VISIBLE });

      expect(txProductRepo.findOne).toHaveBeenCalledWith({
        where: { id: PRODUCT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(managerUpdate).toHaveBeenCalledWith(Product, PRODUCT_ID, {
        avgRating: 4.33,
        ratingCount: 3,
      });
      expect(result).toEqual({
        id: REVIEW_ID,
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        comment: 'Cây khỏe, đóng gói cẩn thận.',
        tags: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
        status: ReviewStatus.VISIBLE,
        createdAt: NOW,
        updatedAt: UPDATED_AT,
      });
    });

    it('nên KHÔNG tính lại rating khi atomic UPDATE trả affected === 0 và trả trạng thái đích (NFR-010, NFR-013)', async () => {
      const existing = createMockReview({ status: ReviewStatus.VISIBLE });
      const queryImpl = jest.fn().mockResolvedValueOnce([[], 0]);

      const { service, managerUpdate } = createServiceHarness({
        reviewById: existing,
        queryImpl,
      });

      const result = await service.updateStatusByAdmin(REVIEW_ID, { status: ReviewStatus.HIDDEN });

      expect(managerUpdate).not.toHaveBeenCalled();
      expect(result.status).toBe(ReviewStatus.HIDDEN);
    });
  });

  describe('Controllers delegation & metadata', () => {
    it('nên gắn @Public() trên ProductReviewsController, dùng AppParseUUIDPipe và không gắn ThrottlerGuard (FR-024, ADR-003)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, ProductReviewsController)).toBe('products');
      expect(Reflect.getMetadata(GUARDS_METADATA, ProductReviewsController)).toBeUndefined();

      const descriptor = Object.getOwnPropertyDescriptor(
        ProductReviewsController.prototype,
        'findProductReviews',
      );
      const handler = descriptor?.value as object;
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':id/reviews');
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();

      const routeArgs = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        ProductReviewsController,
        'findProductReviews',
      ) as Record<string, { data?: string; pipes?: unknown[] }>;
      const idArg = Object.values(routeArgs).find((arg) => arg.data === 'id');
      expect(idArg?.pipes).toContain(AppParseUUIDPipe);
    });

    it('nên gắn @Roles(CUSTOMER) trên ReviewsController và không gắn ThrottlerGuard (FR-025, ADR-003)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, ReviewsController)).toBe('reviews');
      expect(Reflect.getMetadata(ROLES_KEY, ReviewsController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, ReviewsController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, ReviewsController)).toBeUndefined();

      const descriptor = Object.getOwnPropertyDescriptor(ReviewsController.prototype, 'create');
      const handler = descriptor?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
    });

    it('nên gắn @Roles(ADMIN) trên AdminReviewsController và không gắn ThrottlerGuard (FR-026, ADR-003)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, AdminReviewsController)).toBe('admin/reviews');
      expect(Reflect.getMetadata(ROLES_KEY, AdminReviewsController)).toEqual([UserRole.ADMIN]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminReviewsController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, AdminReviewsController)).toBeUndefined();

      for (const methodName of ['findAll', 'updateStatus'] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(
          AdminReviewsController.prototype,
          methodName,
        );
        const handler = descriptor?.value as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }
    });

    it('nên ủy quyền đúng tham số từ 3 controllers sang ReviewsService (FR-024..FR-026)', async () => {
      const publicResponse = {
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      };
      const reviewResponse = {
        id: REVIEW_ID,
        userId: USER_ID,
        productId: PRODUCT_ID,
        orderItemId: ORDER_ITEM_ID_1,
        rating: 5,
        comment: null,
        tags: [],
        status: ReviewStatus.VISIBLE,
        createdAt: NOW,
        updatedAt: NOW,
      };
      const adminListResponse = {
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      };

      const mockService = {
        findPublicByProduct: jest.fn().mockResolvedValue(publicResponse),
        create: jest.fn().mockResolvedValue(reviewResponse),
        findAllAdmin: jest.fn().mockResolvedValue(adminListResponse),
        updateStatusByAdmin: jest.fn().mockResolvedValue({
          ...reviewResponse,
          status: ReviewStatus.HIDDEN,
        }),
      };

      const typedService = mockService as unknown as ReviewsService;
      const productController = new ProductReviewsController(typedService);
      const customerController = new ReviewsController(typedService);
      const adminController = new AdminReviewsController(typedService);

      const paginationQuery = plainToInstance(PaginationQueryDto, { page: 2, limit: 5 });
      const adminQuery = plainToInstance(AdminReviewsQueryDto, {
        status: ReviewStatus.HIDDEN,
        productId: PRODUCT_ID,
      });
      const createDto: CreateReviewDto = { orderItemId: ORDER_ITEM_ID_1, rating: 5 };
      const updateDto: UpdateReviewStatusDto = { status: ReviewStatus.HIDDEN };
      const currentUser: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };

      await expect(productController.findProductReviews(PRODUCT_ID, paginationQuery)).resolves.toBe(
        publicResponse,
      );
      expect(mockService.findPublicByProduct).toHaveBeenCalledWith(PRODUCT_ID, paginationQuery);

      await expect(customerController.create(currentUser, createDto)).resolves.toBe(reviewResponse);
      expect(mockService.create).toHaveBeenCalledWith(USER_ID, createDto);

      await expect(adminController.findAll(adminQuery)).resolves.toBe(adminListResponse);
      expect(mockService.findAllAdmin).toHaveBeenCalledWith(adminQuery);

      await expect(adminController.updateStatus(REVIEW_ID, updateDto)).resolves.toEqual({
        ...reviewResponse,
        status: ReviewStatus.HIDDEN,
      });
      expect(mockService.updateStatusByAdmin).toHaveBeenCalledWith(REVIEW_ID, updateDto);
    });
  });
});
