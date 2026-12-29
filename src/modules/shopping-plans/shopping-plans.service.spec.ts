import 'reflect-metadata';
import { HttpStatus, RequestMethod, ValidationPipe } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { type ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getMetadataArgsStorage } from 'typeorm';
import { type DataSource, type EntityManager, type Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  AGENT_SCOPE_KEY,
  type AgentScopeValue,
} from '../../common/decorators/agent-scope.decorator';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  AgentScope,
  LightRequirement,
  PG_ENUM_NAMES,
  ProductSize,
  ProductType,
  ShoppingPlanStatus,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { bigintTransformer } from '../../common/transformers/bigint.transformer';
import { OrdersModule } from '../orders/orders.module';
import { OrderPricingService } from '../orders/services/order-pricing.service';
import { type Product } from '../products/entities/product.entity';
import { type User } from '../users/entities/user.entity';
import { CreateShoppingPlanDto } from './dto/create-shopping-plan.dto';
import {
  CheckoutPreviewItemResponseDto,
  CheckoutPreviewPricingResponseDto,
  CheckoutPreviewResponseDto,
  ShoppingPlanDetailResponseDto,
  ShoppingPlanItemResponseDto,
  ShoppingPlanListItemResponseDto,
  ShoppingPlanSpaceProfileResponseDto,
} from './dto/shopping-plan-response.dto';
import { CheckoutPreviewQueryDto, ShoppingPlansQueryDto } from './dto/shopping-plans-query.dto';
import { UpdateShoppingPlanDto } from './dto/update-shopping-plan.dto';
import { ShoppingPlanItem } from './entities/shopping-plan-item.entity';
import { ShoppingPlan } from './entities/shopping-plan.entity';
import {
  DEFAULT_FRONTEND_BASE_URL,
  ShoppingPlanItemAvailabilityStatus,
} from './shopping-plans.constants';
import { ShoppingPlansController } from './shopping-plans.controller';
import { ShoppingPlansModule } from './shopping-plans.module';
import { ShoppingPlansService } from './shopping-plans.service';

const USER_ID = '10000000-0000-4000-8000-000000000002';
const PLAN_ID = '90000000-0000-4000-8000-000000000001';
const PLAN_ID_2 = '90000000-0000-4000-8000-000000000002';
const ITEM_ID_1 = '91000000-0000-4000-8000-000000000001';
const ITEM_ID_2 = '91000000-0000-4000-8000-000000000002';
const PRODUCT_ID_1 = '30000000-0000-4000-8000-000000000001';
const PRODUCT_ID_2 = '30000000-0000-4000-8000-000000000002';
const CATEGORY_ID = '20000000-0000-4000-8000-000000000001';
const ORDER_ID = '80000000-0000-4000-8000-000000000001';

function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}

function createMockProduct(overrides: Partial<Product> = {}): Product {
  const now = new Date('2026-12-20T00:00:00.000Z');
  return {
    id: PRODUCT_ID_1,
    categoryId: CATEGORY_ID,
    category: {
      id: CATEGORY_ID,
      name: 'Cây trong nhà',
      slug: 'cay-trong-nha',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    },
    name: 'Cây Kim Tiền',
    scientificName: 'Zamioculcas zamiifolia',
    description: 'Cây phong thủy dễ chăm',
    searchText: 'cay kim tien zamioculcas zamiifolia',
    productType: ProductType.PLANT,
    price: 350_000,
    stock: 10,
    isActive: true,
    size: ProductSize.MEDIUM,
    soilType: null,
    lightRequirement: LightRequirement.LOW_LIGHT,
    wateringIntervalDays: 7,
    careLevel: null,
    isPetFriendly: false,
    toxicityNote: null,
    careTips: null,
    avgRating: 4.5,
    ratingCount: 4,
    images: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockPlanItem(overrides: Partial<ShoppingPlanItem> = {}): ShoppingPlanItem {
  const now = new Date('2026-12-29T08:00:00.000Z');
  const product = overrides.product ?? createMockProduct();
  return {
    id: ITEM_ID_1,
    planId: PLAN_ID,
    plan: undefined as unknown as ShoppingPlan,
    productId: product.id,
    product,
    quantity: 1,
    rationale: 'Chịu bóng tốt',
    warnings: ['Tránh tưới úng'],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createMockPlan(overrides: Partial<ShoppingPlan> = {}): ShoppingPlan {
  const now = new Date('2026-12-29T08:00:00.000Z');
  return {
    id: PLAN_ID,
    userId: USER_ID,
    user: undefined as unknown as User,
    title: 'Combo ban công thiếu sáng',
    spaceProfile: {
      lightRequirement: LightRequirement.LOW_LIGHT,
      hasPets: true,
      wateringIntervalDays: 7,
      roomNote: 'Ban công hướng Bắc',
    },
    budgetVnd: 1_000_000,
    status: ShoppingPlanStatus.DRAFT,
    convertedOrderId: null,
    convertedOrder: null,
    notes: 'Ưu tiên cây dễ chăm',
    items: [createMockPlanItem()],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

interface MockQb {
  select: jest.Mock;
  addSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  innerJoinAndSelect: jest.Mock;
  leftJoinAndSelect: jest.Mock;
  orderBy: jest.Mock;
  addOrderBy: jest.Mock;
  groupBy: jest.Mock;
  skip: jest.Mock;
  take: jest.Mock;
  setLock: jest.Mock;
  getOne: jest.Mock;
  getMany: jest.Mock;
  getManyAndCount: jest.Mock;
  getRawMany: jest.Mock;
}

function createMockQb(): MockQb {
  const qb: MockQb = {
    select: jest.fn(),
    addSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    innerJoinAndSelect: jest.fn(),
    leftJoinAndSelect: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    groupBy: jest.fn(),
    skip: jest.fn(),
    take: jest.fn(),
    setLock: jest.fn(),
    getOne: jest.fn(),
    getMany: jest.fn(),
    getManyAndCount: jest.fn(),
    getRawMany: jest.fn(),
  };

  for (const key of [
    'select',
    'addSelect',
    'where',
    'andWhere',
    'innerJoinAndSelect',
    'leftJoinAndSelect',
    'orderBy',
    'addOrderBy',
    'groupBy',
    'skip',
    'take',
    'setLock',
  ] as const) {
    qb[key].mockReturnValue(qb);
  }

  return qb;
}

function createServiceHarness(frontendBaseUrl?: string) {
  const planRepoQb = createMockQb();
  const itemRepoQb = createMockQb();

  const shoppingPlanRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(planRepoQb),
  } as unknown as Repository<ShoppingPlan>;

  const shoppingPlanItemRepository = {
    createQueryBuilder: jest.fn().mockReturnValue(itemRepoQb),
  } as unknown as Repository<ShoppingPlanItem>;

  const userFindOne = jest.fn();
  const userRepository = {
    findOne: userFindOne,
  } as unknown as Repository<User>;

  const txPlanQb = createMockQb();
  const txProductQb = createMockQb();
  const txReloadPlanQb = createMockQb();

  const managerCreate = jest.fn(<T extends object>(EntityClass: new () => T, data: Partial<T>): T =>
    Object.assign(new EntityClass(), data),
  );
  const managerSave = jest.fn();
  const managerDelete = jest.fn();

  const managerPlanRepo = {
    createQueryBuilder: jest.fn().mockReturnValue(txReloadPlanQb),
  };

  const manager = {
    createQueryBuilder: jest.fn((entity: unknown) => {
      if (entity === ShoppingPlan) return txPlanQb;
      return txProductQb;
    }),
    getRepository: jest.fn().mockReturnValue(managerPlanRepo),
    create: managerCreate,
    save: managerSave,
    delete: managerDelete,
  } as unknown as EntityManager;

  const transaction = jest.fn((cb: (em: EntityManager) => Promise<unknown>) => cb(manager));
  const dataSource = {
    transaction,
  } as unknown as DataSource;

  const orderPricingService = new OrderPricingService();

  const configGet = jest.fn((key: string) =>
    key === 'FRONTEND_BASE_URL' ? frontendBaseUrl : undefined,
  );
  const configService = {
    get: configGet,
  } as unknown as ConfigService;

  const service = new ShoppingPlansService(
    shoppingPlanRepository,
    shoppingPlanItemRepository,
    userRepository,
    dataSource,
    orderPricingService,
    configService,
  );

  return {
    service,
    orderPricingService,
    planRepoQb,
    itemRepoQb,
    userFindOne,
    txPlanQb,
    txProductQb,
    txReloadPlanQb,
    managerCreate,
    managerSave,
    managerDelete,
    transaction,
    configGet,
  };
}

describe('ShoppingPlansModule (T-405)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Entities metadata (ShoppingPlan & ShoppingPlanItem)', () => {
    const storage = getMetadataArgsStorage();

    it('maps ShoppingPlan 1-to-1 with migration shopping_plans table & bigintTransformer', () => {
      const table = storage.tables.find((t) => t.target === ShoppingPlan);
      expect(table?.name).toBe('shopping_plans');

      const columns = storage.columns.filter((c) => c.target === ShoppingPlan);
      const col = (name: string) => columns.find((c) => c.propertyName === name);

      expect(col('title')?.options).toMatchObject({ type: 'varchar', length: 150 });
      expect(col('spaceProfile')?.options).toMatchObject({ type: 'jsonb', nullable: true });
      expect(col('budgetVnd')?.options).toMatchObject({
        type: 'bigint',
        nullable: true,
        transformer: bigintTransformer,
      });
      expect(col('status')?.options).toMatchObject({
        type: 'enum',
        enum: ShoppingPlanStatus,
        enumName: PG_ENUM_NAMES.SHOPPING_PLAN_STATUS,
        default: ShoppingPlanStatus.DRAFT,
      });
      expect(col('convertedOrderId')?.options).toMatchObject({
        type: 'uuid',
        nullable: true,
        unique: true,
      });
      expect(col('notes')?.options).toMatchObject({
        type: 'varchar',
        length: 1000,
        nullable: true,
      });

      const relations = storage.relations.filter((r) => r.target === ShoppingPlan);
      expect(relations.map((r) => r.propertyName)).toEqual(
        expect.arrayContaining(['user', 'convertedOrder', 'items']),
      );
      for (const rel of relations) {
        expect(typeof rel.type).toBe('function');
        (rel.type as () => unknown)();
        if (typeof rel.inverseSideProperty === 'function') {
          (rel.inverseSideProperty as (obj: unknown) => unknown)({ plan: {} });
        }
      }
    });

    it('maps ShoppingPlanItem 1-to-1 with migration shopping_plan_items table & unique constraint', () => {
      const table = storage.tables.find((t) => t.target === ShoppingPlanItem);
      expect(table?.name).toBe('shopping_plan_items');

      const uniques = storage.uniques.filter((u) => u.target === ShoppingPlanItem);
      expect(uniques).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'uq_shopping_plan_items_plan_product',
            columns: ['planId', 'productId'],
          }),
        ]),
      );

      const columns = storage.columns.filter((c) => c.target === ShoppingPlanItem);
      const col = (name: string) => columns.find((c) => c.propertyName === name);

      expect(col('planId')?.options).toMatchObject({ type: 'uuid' });
      expect(col('productId')?.options).toMatchObject({ type: 'uuid' });
      expect(col('quantity')?.options).toMatchObject({ type: 'integer' });
      expect(col('rationale')?.options).toMatchObject({
        type: 'varchar',
        length: 500,
        nullable: true,
      });
      expect(col('warnings')?.options.type).toBe('jsonb');
      expect((col('warnings')?.options.default as () => string)()).toBe("'[]'::jsonb");

      const relations = storage.relations.filter((r) => r.target === ShoppingPlanItem);
      expect(relations.map((r) => r.propertyName)).toEqual(
        expect.arrayContaining(['plan', 'product']),
      );
      for (const rel of relations) {
        (rel.type as () => unknown)();
        if (typeof rel.inverseSideProperty === 'function') {
          (rel.inverseSideProperty as (obj: unknown) => unknown)({ items: [] });
        }
      }
    });
  });

  describe('DTO validation & Swagger metadata', () => {
    const pipe = createValidationPipe();

    it('accepts valid CreateShoppingPlanDto and trims string fields', async () => {
      const result = (await pipe.transform(
        {
          title: '  Combo ban công  ',
          spaceProfile: {
            lightRequirement: LightRequirement.LOW_LIGHT,
            hasPets: true,
            wateringIntervalDays: 7,
            roomNote: '  Góc mát  ',
          },
          budgetVnd: 1_500_000,
          notes: '  Giao cuối tuần  ',
          items: [
            {
              productId: PRODUCT_ID_1,
              quantity: 2,
              rationale: '  Dễ chăm  ',
              warnings: ['  Tránh nắng gắt  '],
            },
          ],
        },
        { type: 'body', metatype: CreateShoppingPlanDto },
      )) as CreateShoppingPlanDto;

      expect(result.title).toBe('Combo ban công');
      expect(result.notes).toBe('Giao cuối tuần');
      expect(result.spaceProfile?.roomNote).toBe('Góc mát');
      expect(result.items[0].rationale).toBe('Dễ chăm');
      expect(result.items[0].warnings).toEqual(['Tránh nắng gắt']);
    });

    it('rejects invalid CreateShoppingPlanDto payloads (empty items, >20 items, qty out of 1..99, budget<=0, mass assignment)', async () => {
      const baseValid = {
        title: 'Plan hợp lệ',
        items: [{ productId: PRODUCT_ID_1, quantity: 1 }],
      };

      // Empty items
      await expect(
        pipe.transform(
          { ...baseValid, items: [] },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();

      // 21 items (> 20)
      const tooManyItems = Array.from({ length: 21 }, (_, idx) => ({
        productId: `30000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
        quantity: 1,
      }));
      await expect(
        pipe.transform(
          { ...baseValid, items: tooManyItems },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();

      // qty 0 and qty 100
      await expect(
        pipe.transform(
          { ...baseValid, items: [{ productId: PRODUCT_ID_1, quantity: 0 }] },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();
      await expect(
        pipe.transform(
          { ...baseValid, items: [{ productId: PRODUCT_ID_1, quantity: 100 }] },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();

      // budgetVnd <= 0
      await expect(
        pipe.transform(
          { ...baseValid, budgetVnd: 0 },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();

      // Mass assignment: status / convertedOrderId forbidden
      await expect(
        pipe.transform(
          { ...baseValid, status: ShoppingPlanStatus.CONVERTED },
          { type: 'body', metatype: CreateShoppingPlanDto },
        ),
      ).rejects.toThrow();
    });

    it('allows nullable clearing on UpdateShoppingPlanDto and rejects mass assignment', async () => {
      const cleared = (await pipe.transform(
        { spaceProfile: null, budgetVnd: null, notes: null },
        { type: 'body', metatype: UpdateShoppingPlanDto },
      )) as UpdateShoppingPlanDto;

      expect(cleared).toEqual({ spaceProfile: null, budgetVnd: null, notes: null });

      await expect(
        pipe.transform(
          { title: 'Updated', status: ShoppingPlanStatus.ARCHIVED },
          { type: 'body', metatype: UpdateShoppingPlanDto },
        ),
      ).rejects.toThrow();
    });

    it('rejects null for non-nullable title and items on UpdateShoppingPlanDto (ERR-T405-VAL-VAL-001)', async () => {
      await expect(
        pipe.transform({ title: null }, { type: 'body', metatype: UpdateShoppingPlanDto }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });

      await expect(
        pipe.transform({ items: null }, { type: 'body', metatype: UpdateShoppingPlanDto }),
      ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
    });

    it('validates ShoppingPlansQueryDto and CheckoutPreviewQueryDto defaults & bounds', async () => {
      const listQuery = (await pipe.transform(
        { status: ShoppingPlanStatus.DRAFT },
        { type: 'query', metatype: ShoppingPlansQueryDto },
      )) as ShoppingPlansQueryDto;
      expect(listQuery.page).toBe(1);
      expect(listQuery.limit).toBe(20);
      expect(listQuery.status).toBe(ShoppingPlanStatus.DRAFT);

      const previewDefault = (await pipe.transform(
        {},
        { type: 'query', metatype: CheckoutPreviewQueryDto },
      )) as CheckoutPreviewQueryDto;
      expect(previewDefault.usedPoints).toBe(0);

      const previewPoints = (await pipe.transform(
        { usedPoints: '25' },
        { type: 'query', metatype: CheckoutPreviewQueryDto },
      )) as CheckoutPreviewQueryDto;
      expect(previewPoints.usedPoints).toBe(25);

      await expect(
        pipe.transform({ usedPoints: '-1' }, { type: 'query', metatype: CheckoutPreviewQueryDto }),
      ).rejects.toThrow();
    });

    it('declares Swagger ApiProperty metadata on all response DTO classes', () => {
      for (const DtoClass of [
        ShoppingPlanSpaceProfileResponseDto,
        ShoppingPlanItemResponseDto,
        ShoppingPlanListItemResponseDto,
        ShoppingPlanDetailResponseDto,
        CheckoutPreviewPricingResponseDto,
        CheckoutPreviewItemResponseDto,
        CheckoutPreviewResponseDto,
      ]) {
        const properties = Reflect.getMetadata(
          'swagger/apiModelPropertiesArray',
          DtoClass.prototype,
        ) as string[] | undefined;
        expect(Array.isArray(properties)).toBe(true);
        expect((properties ?? []).length).toBeGreaterThan(0);
      }
    });
  });

  describe('ShoppingPlansService.create', () => {
    it('creates DRAFT shopping plan and items in a single transaction', async () => {
      const h = createServiceHarness();
      const product1 = createMockProduct({
        id: PRODUCT_ID_1,
        name: 'Cây Kim Tiền',
        price: 350_000,
      });
      const product2 = createMockProduct({
        id: PRODUCT_ID_2,
        name: 'Chậu Gốm Trắng',
        productType: ProductType.POT,
        price: 150_000,
        size: ProductSize.MEDIUM,
      });

      h.txProductQb.getMany.mockResolvedValue([product1, product2]);

      const now = new Date('2026-12-29T08:00:00.000Z');
      h.managerSave
        .mockResolvedValueOnce({
          id: PLAN_ID,
          userId: USER_ID,
          title: 'Combo ban công',
          spaceProfile: { lightRequirement: LightRequirement.LOW_LIGHT },
          budgetVnd: 1_000_000,
          status: ShoppingPlanStatus.DRAFT,
          convertedOrderId: null,
          notes: null,
          createdAt: now,
          updatedAt: now,
        })
        .mockResolvedValueOnce([
          {
            id: ITEM_ID_1,
            planId: PLAN_ID,
            productId: PRODUCT_ID_1,
            quantity: 2,
            rationale: 'Chịu bóng',
            warnings: ['Độc nhẹ với mèo'],
          },
          {
            id: ITEM_ID_2,
            planId: PLAN_ID,
            productId: PRODUCT_ID_2,
            quantity: 1,
            rationale: null,
            warnings: [],
          },
        ]);

      const result = await h.service.create(USER_ID, {
        title: 'Combo ban công',
        spaceProfile: { lightRequirement: LightRequirement.LOW_LIGHT },
        budgetVnd: 1_000_000,
        items: [
          {
            productId: PRODUCT_ID_1,
            quantity: 2,
            rationale: 'Chịu bóng',
            warnings: ['Độc nhẹ với mèo'],
          },
          { productId: PRODUCT_ID_2, quantity: 1 },
        ],
      });

      expect(h.transaction).toHaveBeenCalledTimes(1);
      expect(result.id).toBe(PLAN_ID);
      expect(result.status).toBe(ShoppingPlanStatus.DRAFT);
      expect(result.convertedOrderId).toBeNull();
      expect(result.items).toHaveLength(2);
      expect(result.items[0]).toMatchObject({
        productId: PRODUCT_ID_1,
        productName: 'Cây Kim Tiền',
        price: 350_000,
        isAvailable: true,
        quantity: 2,
        rationale: 'Chịu bóng',
        warnings: ['Độc nhẹ với mèo'],
      });
      expect(result.items[1]).toMatchObject({
        productId: PRODUCT_ID_2,
        productName: 'Chậu Gốm Trắng',
        rationale: null,
        warnings: [],
      });
    });

    it('rejects duplicate productId with 400 DUPLICATE_PLAN_ITEM before opening transaction', async () => {
      const h = createServiceHarness();

      let caught: unknown;
      try {
        await h.service.create(USER_ID, {
          title: 'Trùng món',
          items: [
            { productId: PRODUCT_ID_1, quantity: 1 },
            { productId: PRODUCT_ID_1, quantity: 2 },
          ],
        });
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(appErr.errorCode).toBe(ERROR_CODES.DUPLICATE_PLAN_ITEM);
      expect(appErr.details).toEqual({ productId: PRODUCT_ID_1 });
      expect(h.transaction).not.toHaveBeenCalled();
    });

    it('rejects unavailable product with 400 PRODUCT_NOT_AVAILABLE and details.productId', async () => {
      const h = createServiceHarness();
      h.txProductQb.getMany.mockResolvedValue([createMockProduct({ id: PRODUCT_ID_1 })]);

      let caught: unknown;
      try {
        await h.service.create(USER_ID, {
          title: 'Có sản phẩm ẩn',
          items: [
            { productId: PRODUCT_ID_1, quantity: 1 },
            { productId: PRODUCT_ID_2, quantity: 1 },
          ],
        });
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(AppException);
      const appErr = caught as AppException;
      expect(appErr.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect(appErr.errorCode).toBe(ERROR_CODES.PRODUCT_NOT_AVAILABLE);
      expect(appErr.details).toEqual({ productId: PRODUCT_ID_2 });
    });
  });

  describe('ShoppingPlansService.findAllByUser & findOneByUser', () => {
    it('returns paginated plans sorted by updatedAt DESC with batched itemCount and optional status filter', async () => {
      const h = createServiceHarness();
      const plan1 = createMockPlan({ id: PLAN_ID, status: ShoppingPlanStatus.DRAFT });
      const plan2 = createMockPlan({
        id: PLAN_ID_2,
        title: 'Plan 2',
        status: ShoppingPlanStatus.DRAFT,
      });

      h.planRepoQb.getManyAndCount.mockResolvedValue([[plan1, plan2], 2]);
      h.itemRepoQb.getRawMany.mockResolvedValue([{ planId: PLAN_ID, itemCount: '3' }]);

      const result = await h.service.findAllByUser(USER_ID, {
        page: 1,
        limit: 10,
        status: ShoppingPlanStatus.DRAFT,
      });

      expect(h.planRepoQb.andWhere).toHaveBeenCalledWith('plan.status = :status', {
        status: ShoppingPlanStatus.DRAFT,
      });
      expect(h.planRepoQb.orderBy).toHaveBeenCalledWith('plan.updatedAt', 'DESC');
      expect(result.data).toHaveLength(2);
      expect(result.data[0].itemCount).toBe(3);
      expect(result.data[1].itemCount).toBe(0);
      expect(result.meta).toEqual({
        page: 1,
        limit: 10,
        totalItems: 2,
        totalPages: 1,
      });
    });

    it('skips itemCount query when page has 0 plans', async () => {
      const h = createServiceHarness();
      h.planRepoQb.getManyAndCount.mockResolvedValue([[], 0]);

      const result = await h.service.findAllByUser(USER_ID, { page: 1, limit: 20 });

      expect(result.data).toEqual([]);
      expect(h.itemRepoQb.getRawMany).not.toHaveBeenCalled();
    });

    it('returns plan detail with live product availability (including false when category inactive)', async () => {
      const h = createServiceHarness();
      const hiddenCategoryProduct = createMockProduct({
        id: PRODUCT_ID_2,
        isActive: true,
        category: {
          ...createMockProduct().category,
          isActive: false,
        },
      });
      const plan = createMockPlan({
        items: [
          createMockPlanItem({ id: ITEM_ID_1, product: createMockProduct({ id: PRODUCT_ID_1 }) }),
          createMockPlanItem({
            id: ITEM_ID_2,
            productId: PRODUCT_ID_2,
            product: hiddenCategoryProduct,
          }),
        ],
      });
      h.planRepoQb.getOne.mockResolvedValue(plan);

      const detail = await h.service.findOneByUser(USER_ID, PLAN_ID);

      expect(detail.items[0].isAvailable).toBe(true);
      expect(detail.items[1].isAvailable).toBe(false);
    });

    it('throws 404 NOT_FOUND when plan does not exist or belongs to another user (BR-036)', async () => {
      const h = createServiceHarness();
      h.planRepoQb.getOne.mockResolvedValue(null);

      let caught: unknown;
      try {
        await h.service.findOneByUser(USER_ID, PLAN_ID);
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(AppException);
      expect((caught as AppException).getStatus()).toBe(HttpStatus.NOT_FOUND);
      expect((caught as AppException).errorCode).toBe(ERROR_CODES.NOT_FOUND);
    });
  });

  describe('ShoppingPlansService.update', () => {
    it('updates scalar fields on DRAFT plan without deleting items', async () => {
      const h = createServiceHarness();
      const existingPlan = createMockPlan({ status: ShoppingPlanStatus.DRAFT });
      const updatedPlan = createMockPlan({
        title: 'Tiêu đề mới',
        budgetVnd: null,
        notes: null,
        spaceProfile: null,
      });

      h.txPlanQb.getOne.mockResolvedValue(existingPlan);
      h.managerSave.mockResolvedValue(existingPlan);
      h.txReloadPlanQb.getOne.mockResolvedValue(updatedPlan);

      const result = await h.service.update(USER_ID, PLAN_ID, {
        title: 'Tiêu đề mới',
        budgetVnd: null,
        notes: null,
        spaceProfile: null,
      });

      expect(h.txPlanQb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(h.managerDelete).not.toHaveBeenCalled();
      expect(result.title).toBe('Tiêu đề mới');
      expect(result.budgetVnd).toBeNull();
    });

    it('replaces all items when dto.items is provided on DRAFT plan', async () => {
      const h = createServiceHarness();
      const existingPlan = createMockPlan({ status: ShoppingPlanStatus.DRAFT });
      const product2 = createMockProduct({ id: PRODUCT_ID_2, name: 'Cây Lưỡi Hổ', price: 220_000 });
      const reloadedPlan = createMockPlan({
        items: [
          createMockPlanItem({
            id: ITEM_ID_2,
            productId: PRODUCT_ID_2,
            product: product2,
            quantity: 3,
          }),
        ],
      });

      h.txPlanQb.getOne.mockResolvedValue(existingPlan);
      h.txProductQb.getMany.mockResolvedValue([product2]);
      h.managerSave.mockResolvedValue(existingPlan);
      h.managerDelete.mockResolvedValue({ affected: 1 });
      h.txReloadPlanQb.getOne.mockResolvedValue(reloadedPlan);

      const result = await h.service.update(USER_ID, PLAN_ID, {
        items: [{ productId: PRODUCT_ID_2, quantity: 3, rationale: 'Đổi cây' }],
      });

      expect(h.managerDelete).toHaveBeenCalledWith(ShoppingPlanItem, { planId: PLAN_ID });
      expect(result.items).toHaveLength(1);
      expect(result.items[0].productId).toBe(PRODUCT_ID_2);
    });

    it('rejects duplicate productId in update with 400 DUPLICATE_PLAN_ITEM', async () => {
      const h = createServiceHarness();

      await expect(
        h.service.update(USER_ID, PLAN_ID, {
          items: [
            { productId: PRODUCT_ID_1, quantity: 1 },
            { productId: PRODUCT_ID_1, quantity: 2 },
          ],
        }),
      ).rejects.toMatchObject({ errorCode: ERROR_CODES.DUPLICATE_PLAN_ITEM });
      expect(h.transaction).not.toHaveBeenCalled();
    });

    it.each([ShoppingPlanStatus.CONVERTED, ShoppingPlanStatus.ARCHIVED])(
      'rejects update on %s plan with 409 SHOPPING_PLAN_NOT_DRAFT',
      async (status) => {
        const h = createServiceHarness();
        h.txPlanQb.getOne.mockResolvedValue(createMockPlan({ status }));

        let caught: unknown;
        try {
          await h.service.update(USER_ID, PLAN_ID, { title: 'Không được sửa' });
        } catch (error: unknown) {
          caught = error;
        }

        expect(caught).toBeInstanceOf(AppException);
        expect((caught as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
        expect((caught as AppException).errorCode).toBe(ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT);
      },
    );

    it('throws 404 NOT_FOUND on update when plan belongs to another user or does not exist', async () => {
      const h = createServiceHarness();
      h.txPlanQb.getOne.mockResolvedValue(null);

      await expect(h.service.update(USER_ID, PLAN_ID, { title: 'X' })).rejects.toMatchObject({
        errorCode: ERROR_CODES.NOT_FOUND,
      });
    });

    it('throws 400 PRODUCT_NOT_AVAILABLE when replacement item product is unavailable', async () => {
      const h = createServiceHarness();
      h.txPlanQb.getOne.mockResolvedValue(createMockPlan({ status: ShoppingPlanStatus.DRAFT }));
      h.txProductQb.getMany.mockResolvedValue([]);

      await expect(
        h.service.update(USER_ID, PLAN_ID, {
          items: [{ productId: PRODUCT_ID_2, quantity: 1 }],
        }),
      ).rejects.toMatchObject({
        errorCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
        details: { productId: PRODUCT_ID_2 },
      });
    });
  });

  describe('ShoppingPlansService.archive', () => {
    it('archives a DRAFT plan to ARCHIVED', async () => {
      const h = createServiceHarness();
      const draftPlan = createMockPlan({ status: ShoppingPlanStatus.DRAFT });
      const archivedPlan = createMockPlan({ status: ShoppingPlanStatus.ARCHIVED });

      h.txPlanQb.getOne.mockResolvedValue(draftPlan);
      h.managerSave.mockResolvedValue(archivedPlan);
      h.txReloadPlanQb.getOne.mockResolvedValue(archivedPlan);

      const result = await h.service.archive(USER_ID, PLAN_ID);

      expect(h.txPlanQb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(h.managerSave).toHaveBeenCalledTimes(1);
      expect(result.status).toBe(ShoppingPlanStatus.ARCHIVED);
    });

    it('is idempotent when plan is already ARCHIVED (no extra write)', async () => {
      const h = createServiceHarness();
      const archivedPlan = createMockPlan({ status: ShoppingPlanStatus.ARCHIVED });

      h.txPlanQb.getOne.mockResolvedValue(archivedPlan);
      h.txReloadPlanQb.getOne.mockResolvedValue(archivedPlan);

      const result = await h.service.archive(USER_ID, PLAN_ID);

      expect(h.managerSave).not.toHaveBeenCalled();
      expect(result.status).toBe(ShoppingPlanStatus.ARCHIVED);
    });

    it('rejects archiving a CONVERTED plan with 409 SHOPPING_PLAN_NOT_DRAFT', async () => {
      const h = createServiceHarness();
      h.txPlanQb.getOne.mockResolvedValue(
        createMockPlan({ status: ShoppingPlanStatus.CONVERTED, convertedOrderId: ORDER_ID }),
      );

      let caught: unknown;
      try {
        await h.service.archive(USER_ID, PLAN_ID);
      } catch (error: unknown) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(AppException);
      expect((caught as AppException).getStatus()).toBe(HttpStatus.CONFLICT);
      expect((caught as AppException).errorCode).toBe(ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT);
    });

    it('throws 404 NOT_FOUND when archiving foreign/non-existent plan', async () => {
      const h = createServiceHarness();
      h.txPlanQb.getOne.mockResolvedValue(null);

      await expect(h.service.archive(USER_ID, PLAN_ID)).rejects.toMatchObject({
        errorCode: ERROR_CODES.NOT_FOUND,
      });
    });
  });

  describe('ShoppingPlansService.getCheckoutPreview', () => {
    it('calculates live pricing via OrderPricingService without locking stock and builds handoffUrl', async () => {
      const h = createServiceHarness('https://shop.plantshop.vn/');
      const largePlant = createMockProduct({
        id: PRODUCT_ID_1,
        name: 'Cây Bàng Singapore Lớn',
        productType: ProductType.PLANT,
        size: ProductSize.LARGE,
        price: 400_000,
        stock: 5,
      });
      const plan = createMockPlan({
        status: ShoppingPlanStatus.DRAFT,
        budgetVnd: 500_000,
        items: [createMockPlanItem({ product: largePlant, quantity: 1 })],
      });
      h.planRepoQb.getOne.mockResolvedValue(plan);

      const preview = await h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 0 });

      expect(h.transaction).not.toHaveBeenCalled();
      expect(h.planRepoQb.setLock).not.toHaveBeenCalled();
      expect(h.userFindOne).not.toHaveBeenCalled();
      expect(preview).toMatchObject({
        planId: PLAN_ID,
        status: ShoppingPlanStatus.DRAFT,
        canCheckout: true,
        handoffUrl: `https://shop.plantshop.vn/agent/checkout/${PLAN_ID}`,
        budgetVnd: 500_000,
        isWithinBudget: true,
        pricing: {
          subtotal: 400_000,
          shippingFee: 50_000, // 30k base + 20k LARGE plant surcharge
          maxUsedPoints: 40,
          usedPoints: 0,
          discountAmount: 0,
          totalAmount: 450_000,
          earnedPoints: 20,
        },
      });
      expect(preview.items[0].availabilityStatus).toBe(ShoppingPlanItemAvailabilityStatus.OK);
    });

    it('falls back to DEFAULT_FRONTEND_BASE_URL and returns isWithinBudget=null when budgetVnd is null', async () => {
      const h = createServiceHarness(undefined);
      const product = createMockProduct({ price: 650_000, stock: 8 });
      const plan = createMockPlan({
        budgetVnd: null,
        items: [createMockPlanItem({ product, quantity: 1 })],
      });
      h.planRepoQb.getOne.mockResolvedValue(plan);

      const preview = await h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 0 });

      expect(preview.handoffUrl).toBe(`${DEFAULT_FRONTEND_BASE_URL}/agent/checkout/${PLAN_ID}`);
      expect(preview.budgetVnd).toBeNull();
      expect(preview.isWithinBudget).toBeNull();
      expect(preview.pricing.shippingFee).toBe(0); // >= 500_000 free shipping
    });

    it('flags INSUFFICIENT_STOCK and NOT_AVAILABLE items and sets canCheckout=false & isWithinBudget=false', async () => {
      const h = createServiceHarness();
      const lowStockProduct = createMockProduct({
        id: PRODUCT_ID_1,
        price: 300_000,
        stock: 1,
        isActive: true,
      });
      const inactiveProduct = createMockProduct({
        id: PRODUCT_ID_2,
        price: 300_000,
        stock: 10,
        isActive: false,
      });
      const plan = createMockPlan({
        budgetVnd: 500_000,
        items: [
          createMockPlanItem({
            id: ITEM_ID_1,
            productId: PRODUCT_ID_1,
            product: lowStockProduct,
            quantity: 2,
          }),
          createMockPlanItem({
            id: ITEM_ID_2,
            productId: PRODUCT_ID_2,
            product: inactiveProduct,
            quantity: 1,
          }),
        ],
      });
      h.planRepoQb.getOne.mockResolvedValue(plan);

      const preview = await h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 0 });

      expect(preview.canCheckout).toBe(false);
      expect(preview.isWithinBudget).toBe(false); // 900_000 > 500_000
      expect(preview.items[0].availabilityStatus).toBe(
        ShoppingPlanItemAvailabilityStatus.INSUFFICIENT_STOCK,
      );
      expect(preview.items[1].availabilityStatus).toBe(
        ShoppingPlanItemAvailabilityStatus.NOT_AVAILABLE,
      );
    });

    it('sets canCheckout=false when plan status is not DRAFT even if all items are OK', async () => {
      const h = createServiceHarness();
      const plan = createMockPlan({ status: ShoppingPlanStatus.ARCHIVED });
      h.planRepoQb.getOne.mockResolvedValue(plan);

      const preview = await h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 0 });

      expect(preview.items[0].availabilityStatus).toBe(ShoppingPlanItemAvailabilityStatus.OK);
      expect(preview.canCheckout).toBe(false);
    });

    it('applies usedPoints when > 0 and validates against user greenPoints & maxUsedPoints', async () => {
      const h = createServiceHarness();
      const product = createMockProduct({ price: 520_000, stock: 5 });
      const plan = createMockPlan({
        items: [createMockPlanItem({ product, quantity: 1 })],
      });
      h.planRepoQb.getOne.mockResolvedValue(plan);
      h.userFindOne.mockResolvedValue({ id: USER_ID, greenPoints: 100 });

      const preview = await h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 50 });

      expect(h.userFindOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
        select: { id: true, greenPoints: true },
      });
      expect(preview.pricing).toEqual({
        subtotal: 520_000,
        shippingFee: 0,
        maxUsedPoints: 52,
        usedPoints: 50,
        discountAmount: 50_000,
        totalAmount: 470_000,
        earnedPoints: 23,
      });

      // Exceeds user balance -> POINTS_NOT_ENOUGH
      h.userFindOne.mockResolvedValueOnce({ id: USER_ID, greenPoints: 10 });
      await expect(
        h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 20 }),
      ).rejects.toMatchObject({ errorCode: ERROR_CODES.POINTS_NOT_ENOUGH });

      // Exceeds maxUsedPoints -> POINTS_EXCEED_LIMIT
      h.userFindOne.mockResolvedValueOnce({ id: USER_ID, greenPoints: 500 });
      await expect(
        h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 60 }),
      ).rejects.toMatchObject({ errorCode: ERROR_CODES.POINTS_EXCEED_LIMIT });
    });

    it('throws 404 NOT_FOUND when plan is missing/foreign or user not found with usedPoints > 0', async () => {
      const h = createServiceHarness();
      h.planRepoQb.getOne.mockResolvedValueOnce(null);

      await expect(
        h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 0 }),
      ).rejects.toMatchObject({ errorCode: ERROR_CODES.NOT_FOUND });

      h.planRepoQb.getOne.mockResolvedValueOnce(createMockPlan());
      h.userFindOne.mockResolvedValueOnce(null);

      await expect(
        h.service.getCheckoutPreview(USER_ID, PLAN_ID, { usedPoints: 5 }),
      ).rejects.toMatchObject({ errorCode: ERROR_CODES.NOT_FOUND });
    });
  });

  describe('ShoppingPlansController & ShoppingPlansModule metadata', () => {
    const reflector = new Reflector();

    it('delegates all 6 endpoints cleanly to ShoppingPlansService', async () => {
      const createMock = jest.fn().mockResolvedValue({ id: PLAN_ID });
      const findAllByUserMock = jest.fn().mockResolvedValue({ data: [], meta: {} });
      const findOneByUserMock = jest.fn().mockResolvedValue({ id: PLAN_ID });
      const updateMock = jest.fn().mockResolvedValue({ id: PLAN_ID });
      const archiveMock = jest
        .fn()
        .mockResolvedValue({ id: PLAN_ID, status: ShoppingPlanStatus.ARCHIVED });
      const getCheckoutPreviewMock = jest.fn().mockResolvedValue({ planId: PLAN_ID });

      const mockService = {
        create: createMock,
        findAllByUser: findAllByUserMock,
        findOneByUser: findOneByUserMock,
        update: updateMock,
        archive: archiveMock,
        getCheckoutPreview: getCheckoutPreviewMock,
      } as unknown as ShoppingPlansService;

      const controller = new ShoppingPlansController(mockService);
      const user: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.vn',
        role: UserRole.CUSTOMER,
      };

      await controller.create(user, {
        title: 'Test',
        items: [{ productId: PRODUCT_ID_1, quantity: 1 }],
      });
      expect(createMock).toHaveBeenCalledWith(USER_ID, {
        title: 'Test',
        items: [{ productId: PRODUCT_ID_1, quantity: 1 }],
      });

      await controller.findAll(user, { page: 1, limit: 20 });
      expect(findAllByUserMock).toHaveBeenCalledWith(USER_ID, { page: 1, limit: 20 });

      await controller.findOne(user, PLAN_ID);
      expect(findOneByUserMock).toHaveBeenCalledWith(USER_ID, PLAN_ID);

      await controller.update(user, PLAN_ID, { title: 'New' });
      expect(updateMock).toHaveBeenCalledWith(USER_ID, PLAN_ID, { title: 'New' });

      await controller.archive(user, PLAN_ID);
      expect(archiveMock).toHaveBeenCalledWith(USER_ID, PLAN_ID);

      await controller.getCheckoutPreview(user, PLAN_ID, { usedPoints: 10 });
      expect(getCheckoutPreviewMock).toHaveBeenCalledWith(USER_ID, PLAN_ID, {
        usedPoints: 10,
      });
    });

    it('enforces CUSTOMER role, exact BR-031 @AgentScope matrix, and NO Out-of-Scope convert-order route', () => {
      expect(Reflect.getMetadata(PATH_METADATA, ShoppingPlansController)).toBe('shopping-plans');
      expect(Reflect.getMetadata(ROLES_KEY, ShoppingPlansController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, ShoppingPlansController)).toBeUndefined();

      const expectedRoutes: Array<{
        method: keyof ShoppingPlansController;
        httpMethod: RequestMethod;
        path: string;
        scope: AgentScopeValue;
      }> = [
        { method: 'create', httpMethod: RequestMethod.POST, path: '/', scope: AgentScope.PLAN },
        { method: 'findAll', httpMethod: RequestMethod.GET, path: '/', scope: AgentScope.READ },
        { method: 'findOne', httpMethod: RequestMethod.GET, path: ':id', scope: AgentScope.READ },
        { method: 'update', httpMethod: RequestMethod.PATCH, path: ':id', scope: AgentScope.PLAN },
        {
          method: 'archive',
          httpMethod: RequestMethod.PATCH,
          path: ':id/archive',
          scope: AgentScope.PLAN,
        },
        {
          method: 'getCheckoutPreview',
          httpMethod: RequestMethod.GET,
          path: ':id/checkout-preview',
          scope: AgentScope.READ,
        },
      ];

      const prototype = ShoppingPlansController.prototype;
      const discoveredMethods = Object.getOwnPropertyNames(prototype).filter(
        (name) => name !== 'constructor',
      );
      expect(discoveredMethods).toHaveLength(6);
      expect(discoveredMethods.join(',')).not.toContain('convert');

      for (const route of expectedRoutes) {
        const handler = Object.getOwnPropertyDescriptor(prototype, route.method)?.value as (
          ...args: unknown[]
        ) => unknown;
        expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(route.httpMethod);
        expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(route.path);
        expect(
          reflector.getAllAndOverride<AgentScopeValue | undefined>(AGENT_SCOPE_KEY, [
            handler,
            ShoppingPlansController,
          ]),
        ).toBe(route.scope);
      }
    });

    it('registers ShoppingPlansModule dependencies and exports correctly', () => {
      const imports = Reflect.getMetadata(
        MODULE_METADATA.IMPORTS,
        ShoppingPlansModule,
      ) as unknown[];
      const controllers = Reflect.getMetadata(
        MODULE_METADATA.CONTROLLERS,
        ShoppingPlansModule,
      ) as unknown[];
      const providers = Reflect.getMetadata(
        MODULE_METADATA.PROVIDERS,
        ShoppingPlansModule,
      ) as unknown[];
      const exportsList = Reflect.getMetadata(
        MODULE_METADATA.EXPORTS,
        ShoppingPlansModule,
      ) as unknown[];

      expect(imports).toContain(OrdersModule);
      expect(controllers).toEqual([ShoppingPlansController]);
      expect(providers).toEqual([ShoppingPlansService]);
      expect(exportsList).toEqual([ShoppingPlansService]);
    });
  });
});
