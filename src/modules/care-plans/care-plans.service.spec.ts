import 'reflect-metadata';
import { BadRequestException, HttpStatus, RequestMethod, ValidationPipe } from '@nestjs/common';
import {
  METHOD_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  type DataSource,
  type EntityManager,
  getMetadataArgsStorage,
  type Repository,
} from 'typeorm';
import { AppModule } from '../../app.module';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { AGENT_SCOPE_KEY } from '../../common/decorators/agent-scope.decorator';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  AgentScope,
  CareActionType,
  LightRequirement,
  OrderStatus,
  PG_ENUM_NAMES,
  ProductType,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { type OrderItem } from '../orders/entities/order-item.entity';
import { type Product } from '../products/entities/product.entity';
import { CarePlansController } from './care-plans.controller';
import { CarePlansModule } from './care-plans.module';
import { CarePlansService } from './care-plans.service';
import {
  CareLogResponseDto,
  CarePlanDetailResponseDto,
  CarePlanResponseDto,
  CreateCareLogResponseDto,
  DeleteCarePlanResponseDto,
  DueCarePlanItemResponseDto,
} from './dto/care-plan-response.dto';
import { CarePlansQueryDto } from './dto/care-plans-query.dto';
import { CreateCareLogDto } from './dto/create-care-log.dto';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';
import { UpdateCarePlanDto } from './dto/update-care-plan.dto';
import { CareLog } from './entities/care-log.entity';
import { CarePlan } from './entities/care-plan.entity';
import { CareScheduleService } from './services/care-schedule.service';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const PRODUCT_PLANT_ID = '33333333-3333-4333-8333-333333333333';
const PRODUCT_POT_ID = '44444444-4444-4444-8444-444444444444';
const ORDER_ITEM_ID = '55555555-5555-4555-8555-555555555555';
const CARE_PLAN_ID = '66666666-6666-4666-8666-666666666666';
const CARE_PLAN_ID_2 = '77777777-7777-4777-8777-777777777777';
const CARE_LOG_ID = '88888888-8888-4888-8888-888888888888';

function createPlantProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: PRODUCT_PLANT_ID,
    name: 'Monstera Deliciosa',
    productType: ProductType.PLANT,
    isActive: true,
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: 4,
    careTips: ['Tưới khi mặt đất khô 2cm', 'Tránh nắng gắt trực tiếp'],
    ...overrides,
  } as Product;
}

function createCarePlanEntity(overrides: Partial<CarePlan> = {}): CarePlan {
  const createdAt = new Date('2026-12-20T02:00:00.000Z');
  return {
    id: CARE_PLAN_ID,
    userId: USER_A,
    productId: PRODUCT_PLANT_ID,
    orderItemId: null,
    nickname: 'Monstera Deliciosa',
    lightNote: 'MEDIUM_LIGHT',
    wateringIntervalDays: 3,
    careTips: ['Tưới khi mặt đất khô 2cm'],
    lastWateredAt: new Date('2026-12-26T02:00:00.000Z'),
    isActive: true,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  } as CarePlan;
}

function createCareLogEntity(overrides: Partial<CareLog> = {}): CareLog {
  const performedAt = new Date('2026-12-29T02:00:00.000Z');
  return {
    id: CARE_LOG_ID,
    carePlanId: CARE_PLAN_ID,
    actionType: CareActionType.WATER,
    note: 'Tưới 300ml',
    performedAt,
    createdAt: performedAt,
    updatedAt: performedAt,
    ...overrides,
  } as CareLog;
}

async function expectAppException(
  promise: Promise<unknown>,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
}

describe('CarePlansModule (Entities, DTOs, Service, Controller, Module)', () => {
  describe('Entities metadata (CarePlan & CareLog)', () => {
    it('maps CarePlan and CareLog entities 1-to-1 to care_plans and care_logs schema', () => {
      const storage = getMetadataArgsStorage();

      const carePlanTable = storage.tables.find((t) => t.target === CarePlan);
      const careLogTable = storage.tables.find((t) => t.target === CareLog);
      expect(carePlanTable?.name).toBe('care_plans');
      expect(careLogTable?.name).toBe('care_logs');

      const carePlanColumns = storage.columns
        .filter((c) => c.target === CarePlan)
        .map((c) => c.propertyName);
      expect(carePlanColumns).toEqual(
        expect.arrayContaining([
          'id',
          'userId',
          'productId',
          'orderItemId',
          'nickname',
          'lightNote',
          'wateringIntervalDays',
          'careTips',
          'lastWateredAt',
          'isActive',
          'createdAt',
          'updatedAt',
        ]),
      );

      const actionTypeCol = storage.columns.find(
        (c) => c.target === CareLog && c.propertyName === 'actionType',
      );
      expect(actionTypeCol?.options.type).toBe('enum');
      expect(actionTypeCol?.options.enumName).toBe(PG_ENUM_NAMES.CARE_ACTION_TYPE);

      // Invoke TypeORM relation arrow functions for full coverage
      const relations = storage.relations.filter(
        (r) => r.target === CarePlan || r.target === CareLog,
      );
      expect(relations.length).toBeGreaterThanOrEqual(5);
      for (const rel of relations) {
        if (typeof rel.type === 'function') {
          expect((rel.type as () => unknown)()).toBeDefined();
        }
        if (typeof rel.inverseSideProperty === 'function') {
          const inverseFn = rel.inverseSideProperty as (obj: Record<string, unknown>) => unknown;
          inverseFn({ logs: [], carePlan: {} });
        }
      }

      const defaultFns = storage.columns
        .filter(
          (c) =>
            (c.target === CarePlan || c.target === CareLog) &&
            typeof c.options.default === 'function',
        )
        .map((c) => (c.options.default as () => string)());
      expect(defaultFns).toEqual(expect.arrayContaining(["'[]'::jsonb", 'NOW()']));
    });
  });

  describe('DTO validation, @TransformBoolean & Swagger metadata', () => {
    it('validates CreateCarePlanDto trimming, bounds, and ISO date', async () => {
      const valid = plainToInstance(CreateCarePlanDto, {
        productId: PRODUCT_PLANT_ID,
        nickname: '  Monstera bàn làm việc  ',
        lightNote: '  Gần cửa sổ  ',
        wateringIntervalDays: 5,
        careTips: ['Tưới 2 lần/tuần'],
        lastWateredAt: '2026-12-28T08:00:00.000Z',
      });
      expect(valid.nickname).toBe('Monstera bàn làm việc');
      expect(valid.lightNote).toBe('Gần cửa sổ');
      expect(await validate(valid)).toHaveLength(0);

      const validNullLastWatered = plainToInstance(CreateCarePlanDto, {
        productId: PRODUCT_PLANT_ID,
        lastWateredAt: null,
        lightNote: null,
      });
      expect(await validate(validNullLastWatered)).toHaveLength(0);

      const invalid = plainToInstance(CreateCarePlanDto, {
        productId: 'not-a-uuid',
        wateringIntervalDays: 31,
        lastWateredAt: '2026-99-99',
      });
      const errors = await validate(invalid);
      expect(errors.map((e) => e.property)).toEqual(
        expect.arrayContaining(['productId', 'wateringIntervalDays', 'lastWateredAt']),
      );
    });

    it('parses CarePlansQueryDto.isActive with @TransformBoolean() and defaults to true', async () => {
      const defaultDto = plainToInstance(CarePlansQueryDto, {});
      expect(defaultDto.isActive).toBe(true);
      expect(await validate(defaultDto)).toHaveLength(0);

      const trueDto = plainToInstance(CarePlansQueryDto, { isActive: 'true' });
      expect(trueDto.isActive).toBe(true);
      expect(await validate(trueDto)).toHaveLength(0);

      const falseDto = plainToInstance(CarePlansQueryDto, { isActive: 'false' });
      expect(falseDto.isActive).toBe(false);
      expect(await validate(falseDto)).toHaveLength(0);

      const invalidDto = plainToInstance(CarePlansQueryDto, { isActive: 'yes' });
      const errors = await validate(invalidDto);
      expect(errors.some((e) => e.property === 'isActive')).toBe(true);
    });

    it('validates UpdateCarePlanDto and CreateCareLogDto', async () => {
      const validUpdate = plainToInstance(UpdateCarePlanDto, {
        nickname: '  Cây mới  ',
        wateringIntervalDays: 10,
        lightNote: '  Ban công  ',
        careTips: ['Lau lá'],
        isActive: false,
      });
      expect(validUpdate.nickname).toBe('Cây mới');
      expect(await validate(validUpdate)).toHaveLength(0);

      const invalidUpdate = plainToInstance(UpdateCarePlanDto, {
        nickname: '   ',
        wateringIntervalDays: 0,
      });
      const updateErrors = await validate(invalidUpdate);
      expect(updateErrors.map((e) => e.property)).toEqual(
        expect.arrayContaining(['nickname', 'wateringIntervalDays']),
      );

      const validLog = plainToInstance(CreateCareLogDto, {
        actionType: CareActionType.WATER,
        note: '  Tưới đủ ẩm  ',
        performedAt: '2026-12-29T01:00:00.000Z',
      });
      expect(validLog.note).toBe('Tưới đủ ẩm');
      expect(await validate(validLog)).toHaveLength(0);

      const invalidLog = plainToInstance(CreateCareLogDto, {
        actionType: 'INVALID_ACTION',
        performedAt: 'not-iso',
      });
      const logErrors = await validate(invalidLog);
      expect(logErrors.map((e) => e.property)).toEqual(
        expect.arrayContaining(['actionType', 'performedAt']),
      );
    });

    it('rejects null on non-nullable fields via ValidationPipe and accepts null on nullable fields', async () => {
      const pipe = new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      });

      // UpdateCarePlanDto: reject null on nickname, wateringIntervalDays, careTips, isActive
      for (const payload of [
        { nickname: null },
        { wateringIntervalDays: null },
        { careTips: null },
        { isActive: null },
      ]) {
        await expect(
          pipe.transform(payload, { type: 'body', metatype: UpdateCarePlanDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      // UpdateCarePlanDto: accept null on lightNote and empty payload (all undefined)
      const allowedUpdate = (await pipe.transform(
        { lightNote: null },
        { type: 'body', metatype: UpdateCarePlanDto },
      )) as UpdateCarePlanDto;
      expect(allowedUpdate.lightNote).toBeNull();

      const emptyUpdate = (await pipe.transform(
        {},
        { type: 'body', metatype: UpdateCarePlanDto },
      )) as UpdateCarePlanDto;
      expect(emptyUpdate).toBeInstanceOf(UpdateCarePlanDto);

      // CreateCarePlanDto: reject null on orderItemId, productId, nickname, wateringIntervalDays, careTips
      for (const payload of [
        { orderItemId: null },
        { productId: null },
        { productId: PRODUCT_PLANT_ID, nickname: null },
        { productId: PRODUCT_PLANT_ID, wateringIntervalDays: null },
        { productId: PRODUCT_PLANT_ID, careTips: null },
      ]) {
        await expect(
          pipe.transform(payload, { type: 'body', metatype: CreateCarePlanDto }),
        ).rejects.toBeInstanceOf(BadRequestException);
      }

      // CreateCarePlanDto: accept null on lightNote and lastWateredAt
      const allowedCreate = (await pipe.transform(
        { productId: PRODUCT_PLANT_ID, lightNote: null, lastWateredAt: null },
        { type: 'body', metatype: CreateCarePlanDto },
      )) as CreateCarePlanDto;
      expect(allowedCreate.lightNote).toBeNull();
      expect(allowedCreate.lastWateredAt).toBeNull();

      // CreateCareLogDto: reject null on performedAt
      await expect(
        pipe.transform(
          { actionType: CareActionType.WATER, performedAt: null },
          { type: 'body', metatype: CreateCareLogDto },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      // CreateCareLogDto: accept null on note and omitted performedAt
      const allowedLog = (await pipe.transform(
        { actionType: CareActionType.WATER, note: null },
        { type: 'body', metatype: CreateCareLogDto },
      )) as CreateCareLogDto;
      expect(allowedLog.note).toBeNull();
      expect(allowedLog.performedAt).toBeUndefined();
    });

    it('declares Swagger ApiProperty metadata on all Care Plans response DTOs', () => {
      for (const DtoClass of [
        CareLogResponseDto,
        CarePlanResponseDto,
        DueCarePlanItemResponseDto,
        CarePlanDetailResponseDto,
        DeleteCarePlanResponseDto,
        CreateCareLogResponseDto,
      ]) {
        const props = Reflect.getMetadata('swagger/apiModelPropertiesArray', DtoClass.prototype) as
          string[] | undefined;
        expect(props && props.length).toBeGreaterThan(0);
      }
    });
  });

  describe('CarePlansService', () => {
    let service: CarePlansService;
    let careScheduleService: CareScheduleService;
    let carePlanRepository: {
      create: jest.Mock;
      save: jest.Mock;
      findAndCount: jest.Mock;
      find: jest.Mock;
      findOne: jest.Mock;
      delete: jest.Mock;
    };
    let careLogRepository: { find: jest.Mock };
    let productRepository: { findOne: jest.Mock };
    let orderItemRepository: { findOne: jest.Mock };
    let txCarePlanRepo: { findOne: jest.Mock; save: jest.Mock };
    let txCareLogRepo: { create: jest.Mock; save: jest.Mock };
    let dataSource: Pick<DataSource, 'transaction'>;

    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2026-12-29T03:00:00.000Z')); // 10:00 GMT+7 2026-12-29

      careScheduleService = new CareScheduleService();

      carePlanRepository = {
        create: jest.fn((input: Partial<CarePlan>) => ({
          id: CARE_PLAN_ID,
          createdAt: new Date('2026-12-29T03:00:00.000Z'),
          updatedAt: new Date('2026-12-29T03:00:00.000Z'),
          ...input,
        })),
        save: jest.fn((entity: CarePlan) => Promise.resolve(entity)),
        findAndCount: jest.fn(),
        find: jest.fn(),
        findOne: jest.fn(),
        delete: jest.fn(),
      };
      careLogRepository = {
        find: jest.fn(),
      };
      productRepository = {
        findOne: jest.fn(),
      };
      orderItemRepository = {
        findOne: jest.fn(),
      };
      txCarePlanRepo = {
        findOne: jest.fn(),
        save: jest.fn((entity: CarePlan) => Promise.resolve(entity)),
      };
      txCareLogRepo = {
        create: jest.fn((input: Partial<CareLog>) => ({
          id: CARE_LOG_ID,
          createdAt: new Date('2026-12-29T03:00:00.000Z'),
          updatedAt: new Date('2026-12-29T03:00:00.000Z'),
          ...input,
        })),
        save: jest.fn((entity: CareLog) => Promise.resolve(entity)),
      };

      const txManager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === CarePlan) return txCarePlanRepo;
          if (entity === CareLog) return txCareLogRepo;
          throw new Error('Unexpected repository');
        }),
      } as unknown as EntityManager;

      dataSource = {
        transaction: jest.fn(async (cb: (manager: EntityManager) => Promise<unknown>) =>
          cb(txManager),
        ) as unknown as DataSource['transaction'],
      };

      service = new CarePlansService(
        carePlanRepository as unknown as Repository<CarePlan>,
        careLogRepository as unknown as Repository<CareLog>,
        productRepository as unknown as Repository<Product>,
        orderItemRepository as unknown as Repository<OrderItem>,
        careScheduleService,
        dataSource as DataSource,
      );
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    describe('create()', () => {
      it('rejects when neither orderItemId nor productId is provided, or when both are provided (400 VALIDATION_ERROR)', async () => {
        await expectAppException(
          service.create(USER_A, {}),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        await expectAppException(
          service.create(USER_A, { orderItemId: ORDER_ITEM_ID, productId: PRODUCT_PLANT_ID }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      });

      it('creates care plan from DELIVERED orderItemId owned by user with default snapshots', async () => {
        const product = createPlantProduct();
        orderItemRepository.findOne.mockResolvedValue({
          id: ORDER_ITEM_ID,
          productId: product.id,
          product,
          order: { userId: USER_A, orderStatus: OrderStatus.DELIVERED },
        });

        const result = await service.create(USER_A, { orderItemId: ORDER_ITEM_ID });

        expect(result.userId).toBe(USER_A);
        expect(result.productId).toBe(PRODUCT_PLANT_ID);
        expect(result.orderItemId).toBe(ORDER_ITEM_ID);
        expect(result.nickname).toBe('Monstera Deliciosa');
        expect(result.lightNote).toBe(LightRequirement.MEDIUM_LIGHT);
        expect(result.wateringIntervalDays).toBe(4);
        expect(result.careTips).toEqual(['Tưới khi mặt đất khô 2cm', 'Tránh nắng gắt trực tiếp']);
        expect(result.lastWateredAt).toEqual(new Date('2026-12-29T03:00:00.000Z'));
        expect(result.nextWateringDate).toBe('2027-01-02');
        expect(result.isDue).toBe(false);
        expect(result.overdueDays).toBe(0);
      });

      it('rejects orderItemId that does not exist or belongs to another user (404 ORDER_ITEM_NOT_FOUND)', async () => {
        orderItemRepository.findOne.mockResolvedValue(null);
        await expectAppException(
          service.create(USER_A, { orderItemId: ORDER_ITEM_ID }),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.ORDER_ITEM_NOT_FOUND,
        );

        orderItemRepository.findOne.mockResolvedValue({
          id: ORDER_ITEM_ID,
          product: createPlantProduct(),
          order: { userId: USER_B, orderStatus: OrderStatus.DELIVERED },
        });
        await expectAppException(
          service.create(USER_A, { orderItemId: ORDER_ITEM_ID }),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.ORDER_ITEM_NOT_FOUND,
        );
      });

      it('rejects orderItemId whose order is not DELIVERED (409 ORDER_NOT_DELIVERED)', async () => {
        orderItemRepository.findOne.mockResolvedValue({
          id: ORDER_ITEM_ID,
          product: createPlantProduct(),
          order: { userId: USER_A, orderStatus: OrderStatus.SHIPPING },
        });

        await expectAppException(
          service.create(USER_A, { orderItemId: ORDER_ITEM_ID }),
          HttpStatus.CONFLICT,
          ERROR_CODES.ORDER_NOT_DELIVERED,
        );
      });

      it('creates care plan from inactive PLANT productId (isActive = false allowed) with explicit lastWateredAt = null', async () => {
        const hiddenPlant = createPlantProduct({
          isActive: false,
          lightRequirement: null,
          wateringIntervalDays: null,
          careTips: null,
        });
        productRepository.findOne.mockResolvedValue(hiddenPlant);

        const result = await service.create(USER_A, {
          productId: PRODUCT_PLANT_ID,
          nickname: 'Cây góc cửa sổ',
          lightNote: '   ',
          lastWateredAt: null,
        });

        expect(productRepository.findOne).toHaveBeenCalledWith({
          where: { id: PRODUCT_PLANT_ID },
        });
        expect(result.orderItemId).toBeNull();
        expect(result.nickname).toBe('Cây góc cửa sổ');
        expect(result.lightNote).toBeNull();
        expect(result.wateringIntervalDays).toBe(3); // default fallback
        expect(result.careTips).toEqual([]);
        expect(result.lastWateredAt).toBeNull();
        expect(result.nextWateringDate).toBe('2026-12-29');
        expect(result.isDue).toBe(true);
        expect(result.overdueDays).toBe(0);
      });

      it('creates care plan with custom overrides and explicit ISO lastWateredAt', async () => {
        productRepository.findOne.mockResolvedValue(createPlantProduct());

        const result = await service.create(USER_A, {
          productId: PRODUCT_PLANT_ID,
          wateringIntervalDays: 2,
          lightNote: 'Ánh sáng gián tiếp',
          careTips: ['Phun sương sáng'],
          lastWateredAt: '2026-12-25T02:00:00.000Z',
        });

        expect(result.wateringIntervalDays).toBe(2);
        expect(result.lightNote).toBe('Ánh sáng gián tiếp');
        expect(result.careTips).toEqual(['Phun sương sáng']);
        expect(result.nextWateringDate).toBe('2026-12-27');
        expect(result.isDue).toBe(true);
        expect(result.overdueDays).toBe(2);
      });

      it('rejects missing productId (404 NOT_FOUND) and non-PLANT product (400 CARE_PLAN_PLANT_ONLY)', async () => {
        productRepository.findOne.mockResolvedValue(null);
        await expectAppException(
          service.create(USER_A, { productId: PRODUCT_POT_ID }),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );

        productRepository.findOne.mockResolvedValue(
          createPlantProduct({ id: PRODUCT_POT_ID, productType: ProductType.POT }),
        );
        await expectAppException(
          service.create(USER_A, { productId: PRODUCT_POT_ID }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.CARE_PLAN_PLANT_ONLY,
        );
      });

      it('rejects invalid or future (> +5m) lastWateredAt (400 VALIDATION_ERROR)', async () => {
        await expectAppException(
          service.create(USER_A, {
            productId: PRODUCT_PLANT_ID,
            lastWateredAt: '2026-12-29T03:06:00.000Z', // +6 minutes
          }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        await expectAppException(
          service.create(USER_A, {
            productId: PRODUCT_PLANT_ID,
            lastWateredAt: 'not-a-date',
          }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      });
    });

    describe('findAllByUser()', () => {
      it('returns paginated care plans filtered by userId and isActive with computed GMT+7 schedule', async () => {
        const plan = createCarePlanEntity({
          lastWateredAt: new Date('2026-12-26T02:00:00.000Z'), // 2026-12-26 + 3 = 2026-12-29 (due today)
          wateringIntervalDays: 3,
        });
        carePlanRepository.findAndCount.mockResolvedValue([[plan], 1]);

        const result = await service.findAllByUser(USER_A, {
          isActive: true,
          page: 1,
          limit: 20,
        });

        expect(carePlanRepository.findAndCount).toHaveBeenCalledWith({
          where: { userId: USER_A, isActive: true },
          order: { createdAt: 'DESC', id: 'DESC' },
          skip: 0,
          take: 20,
        });
        expect(result.data).toHaveLength(1);
        expect(result.data[0].nextWateringDate).toBe('2026-12-29');
        expect(result.data[0].isDue).toBe(true);
        expect(result.data[0].overdueDays).toBe(0);
        expect(result.meta).toEqual({ page: 1, limit: 20, totalItems: 1, totalPages: 1 });
      });
    });

    describe('findDueByUser()', () => {
      it('filters isDue === true, sorts overdueDays DESC then createdAt ASC then id ASC, paginates, and attaches todayGmt7', async () => {
        const notDue = createCarePlanEntity({
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          lastWateredAt: new Date('2026-12-28T02:00:00.000Z'),
          wateringIntervalDays: 3, // next = 2026-12-31 (not due)
        });
        const dueTodayOlder = createCarePlanEntity({
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
          lastWateredAt: new Date('2026-12-26T02:00:00.000Z'),
          wateringIntervalDays: 3, // overdueDays = 0
          createdAt: new Date('2026-12-10T00:00:00.000Z'),
        });
        const dueTodayNewer = createCarePlanEntity({
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          lastWateredAt: null, // overdueDays = 0
          wateringIntervalDays: 5,
          createdAt: new Date('2026-12-15T00:00:00.000Z'),
        });
        const dueTodaySameTimeHigherId = createCarePlanEntity({
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          lastWateredAt: null, // overdueDays = 0
          wateringIntervalDays: 5,
          createdAt: new Date('2026-12-15T00:00:00.000Z'),
        });
        const overdue5Days = createCarePlanEntity({
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          lastWateredAt: new Date('2026-12-21T02:00:00.000Z'),
          wateringIntervalDays: 3, // next = 2026-12-24 -> overdueDays = 5
          createdAt: new Date('2026-12-20T00:00:00.000Z'),
        });

        carePlanRepository.find.mockResolvedValue([
          notDue,
          dueTodaySameTimeHigherId,
          dueTodayNewer,
          dueTodayOlder,
          overdue5Days,
        ]);

        const page1 = await service.findDueByUser(USER_A, { page: 1, limit: 2 });
        expect(page1.meta).toEqual({ page: 1, limit: 2, totalItems: 4, totalPages: 2 });
        expect(page1.data.map((item) => item.id)).toEqual([overdue5Days.id, dueTodayOlder.id]);
        expect(page1.data[0].overdueDays).toBe(5);
        expect(page1.data[0].todayGmt7).toBe('2026-12-29');

        const page2 = await service.findDueByUser(USER_A, { page: 2, limit: 2 });
        expect(page2.data.map((item) => item.id)).toEqual([
          dueTodayNewer.id,
          dueTodaySameTimeHigherId.id,
        ]);
      });
    });

    describe('findOneByUser()', () => {
      it('returns detail with recent logs ordered performedAt DESC and isolates foreign users with 404 NOT_FOUND', async () => {
        const plan = createCarePlanEntity();
        const log = createCareLogEntity();
        carePlanRepository.findOne.mockResolvedValue(plan);
        careLogRepository.find.mockResolvedValue([log]);

        const detail = await service.findOneByUser(USER_A, CARE_PLAN_ID);
        expect(detail.id).toBe(CARE_PLAN_ID);
        expect(detail.logs).toHaveLength(1);
        expect(detail.logs[0].actionType).toBe(CareActionType.WATER);

        carePlanRepository.findOne.mockResolvedValue(null);
        await expectAppException(
          service.findOneByUser(USER_B, CARE_PLAN_ID),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
      });
    });

    describe('update()', () => {
      it('updates fields and immediately recalculates nextWateringDate/isDue/overdueDays', async () => {
        const plan = createCarePlanEntity({
          lastWateredAt: new Date('2026-12-25T02:00:00.000Z'),
          wateringIntervalDays: 7,
        });
        carePlanRepository.findOne.mockResolvedValue(plan);

        const updated = await service.update(USER_A, CARE_PLAN_ID, {
          nickname: 'Tên mới',
          wateringIntervalDays: 2,
          lightNote: '',
          careTips: ['Tip mới'],
          isActive: false,
        });

        expect(updated.nickname).toBe('Tên mới');
        expect(updated.wateringIntervalDays).toBe(2);
        expect(updated.lightNote).toBeNull();
        expect(updated.careTips).toEqual(['Tip mới']);
        expect(updated.isActive).toBe(false);
        expect(updated.nextWateringDate).toBe('2026-12-27');
        expect(updated.isDue).toBe(true);
        expect(updated.overdueDays).toBe(2);
      });

      it('returns 404 NOT_FOUND for missing or foreign care plan', async () => {
        carePlanRepository.findOne.mockResolvedValue(null);
        await expectAppException(
          service.update(USER_B, CARE_PLAN_ID, { nickname: 'Hack' }),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
      });
    });

    describe('remove()', () => {
      it('deletes owned care plan and returns { deleted: true }', async () => {
        carePlanRepository.delete.mockResolvedValue({ affected: 1, raw: [] });
        expect(await service.remove(USER_A, CARE_PLAN_ID)).toEqual({ deleted: true });
      });

      it('throws 404 NOT_FOUND when care plan does not exist or belongs to another user', async () => {
        carePlanRepository.delete.mockResolvedValue({ affected: 0, raw: [] });
        await expectAppException(
          service.remove(USER_B, CARE_PLAN_ID),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
      });
    });

    describe('createLog()', () => {
      it('updates lastWateredAt in same transaction with pessimistic_write lock when actionType is WATER and performedAt is newer', async () => {
        const plan = createCarePlanEntity({
          lastWateredAt: new Date('2026-12-25T02:00:00.000Z'),
          wateringIntervalDays: 3,
        });
        txCarePlanRepo.findOne.mockResolvedValue(plan);

        const result = await service.createLog(USER_A, CARE_PLAN_ID, {
          actionType: CareActionType.WATER,
          note: 'Tưới sáng',
        });

        expect(txCarePlanRepo.findOne).toHaveBeenCalledWith({
          where: { id: CARE_PLAN_ID, userId: USER_A },
          lock: { mode: 'pessimistic_write' },
        });
        expect(txCareLogRepo.save).toHaveBeenCalledTimes(1);
        expect(txCarePlanRepo.save).toHaveBeenCalledTimes(1);
        expect(result.log.actionType).toBe(CareActionType.WATER);
        expect(result.carePlan.lastWateredAt).toEqual(new Date('2026-12-29T03:00:00.000Z'));
        expect(result.carePlan.nextWateringDate).toBe('2027-01-01');
        expect(result.carePlan.isDue).toBe(false);
        expect(result.carePlan.overdueDays).toBe(0);
      });

      it('updates lastWateredAt when plan.lastWateredAt is null and actionType is WATER', async () => {
        const plan = createCarePlanEntity({ lastWateredAt: null, wateringIntervalDays: 2 });
        txCarePlanRepo.findOne.mockResolvedValue(plan);

        const result = await service.createLog(USER_A, CARE_PLAN_ID, {
          actionType: CareActionType.WATER,
          performedAt: '2026-12-29T02:00:00.000Z',
        });

        expect(txCarePlanRepo.save).toHaveBeenCalledTimes(1);
        expect(result.carePlan.lastWateredAt).toEqual(new Date('2026-12-29T02:00:00.000Z'));
        expect(result.carePlan.nextWateringDate).toBe('2026-12-31');
      });

      it('does NOT overwrite lastWateredAt when WATER log performedAt is older than or equal to existing lastWateredAt', async () => {
        const newerWateredAt = new Date('2026-12-29T02:00:00.000Z');
        const plan = createCarePlanEntity({
          lastWateredAt: newerWateredAt,
          wateringIntervalDays: 3,
        });
        txCarePlanRepo.findOne.mockResolvedValue(plan);

        const result = await service.createLog(USER_A, CARE_PLAN_ID, {
          actionType: CareActionType.WATER,
          performedAt: '2026-12-27T02:00:00.000Z',
        });

        expect(txCareLogRepo.save).toHaveBeenCalledTimes(1);
        expect(txCarePlanRepo.save).not.toHaveBeenCalled();
        expect(result.carePlan.lastWateredAt).toEqual(newerWateredAt);
      });

      it.each([
        CareActionType.FERTILIZE,
        CareActionType.PRUNE,
        CareActionType.MIST,
        CareActionType.NOTE,
      ])('does NOT update lastWateredAt when actionType is %s', async (actionType) => {
        const originalWateredAt = new Date('2026-12-24T02:00:00.000Z');
        const plan = createCarePlanEntity({ lastWateredAt: originalWateredAt });
        txCarePlanRepo.findOne.mockResolvedValue(plan);

        const result = await service.createLog(USER_A, CARE_PLAN_ID, {
          actionType,
          note: 'Chăm sóc bổ sung',
        });

        expect(txCareLogRepo.save).toHaveBeenCalledTimes(1);
        expect(txCarePlanRepo.save).not.toHaveBeenCalled();
        expect(result.carePlan.lastWateredAt).toEqual(originalWateredAt);
      });

      it('rejects future performedAt (> now + 5m) with 400 VALIDATION_ERROR and foreign plan with 404 NOT_FOUND', async () => {
        await expectAppException(
          service.createLog(USER_A, CARE_PLAN_ID, {
            actionType: CareActionType.WATER,
            performedAt: '2026-12-29T03:05:01.000Z',
          }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );

        await expectAppException(
          service.createLog(USER_A, CARE_PLAN_ID, {
            actionType: CareActionType.WATER,
            performedAt: 'invalid-date',
          }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );

        txCarePlanRepo.findOne.mockResolvedValue(null);
        await expectAppException(
          service.createLog(USER_B, CARE_PLAN_ID, { actionType: CareActionType.NOTE }),
          HttpStatus.NOT_FOUND,
          ERROR_CODES.NOT_FOUND,
        );
      });
    });
  });

  describe('CarePlansController & CarePlansModule wiring', () => {
    const reflector = new Reflector();

    it('declares static GET due BEFORE GET :id, exact @AgentScope per BR-031, @Roles(CUSTOMER), AppParseUUIDPipe, and Swagger metadata', () => {
      expect(Reflect.getMetadata(PATH_METADATA, CarePlansController)).toBe('care-plans');
      expect(Reflect.getMetadata(ROLES_KEY, CarePlansController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, CarePlansController)).toBeUndefined();
      expect(Reflect.getMetadata('swagger/apiUseTags', CarePlansController)).toEqual([
        'Care Plans',
      ]);

      // Static GET due MUST be declared before dynamic GET :id
      const methodNames = Object.getOwnPropertyNames(CarePlansController.prototype);
      expect(methodNames.indexOf('findDue')).toBeGreaterThan(-1);
      expect(methodNames.indexOf('findOne')).toBeGreaterThan(-1);
      expect(methodNames.indexOf('findDue')).toBeLessThan(methodNames.indexOf('findOne'));

      const expectedRoutes = [
        {
          name: 'create',
          http: RequestMethod.POST,
          path: '/',
          scope: AgentScope.PLAN,
          hasUuidParam: false,
        },
        {
          name: 'findAll',
          http: RequestMethod.GET,
          path: '/',
          scope: AgentScope.READ,
          hasUuidParam: false,
        },
        {
          name: 'findDue',
          http: RequestMethod.GET,
          path: 'due',
          scope: AgentScope.READ,
          hasUuidParam: false,
        },
        {
          name: 'findOne',
          http: RequestMethod.GET,
          path: ':id',
          scope: AgentScope.READ,
          hasUuidParam: true,
        },
        {
          name: 'update',
          http: RequestMethod.PATCH,
          path: ':id',
          scope: AgentScope.PLAN,
          hasUuidParam: true,
        },
        {
          name: 'remove',
          http: RequestMethod.DELETE,
          path: ':id',
          scope: AgentScope.PLAN,
          hasUuidParam: true,
        },
        {
          name: 'createLog',
          http: RequestMethod.POST,
          path: ':id/logs',
          scope: AgentScope.PLAN,
          hasUuidParam: true,
        },
      ];

      for (const route of expectedRoutes) {
        const handler = Object.getOwnPropertyDescriptor(CarePlansController.prototype, route.name)
          ?.value as (...args: unknown[]) => unknown;
        expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(route.http);
        expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(route.path);
        expect(reflector.get(AGENT_SCOPE_KEY, handler)).toBe(route.scope);
        expect(Reflect.getMetadata('swagger/apiOperation', handler)).toBeDefined();

        if (route.hasUuidParam) {
          const routeArgs = Reflect.getMetadata(
            ROUTE_ARGS_METADATA,
            CarePlansController,
            route.name,
          ) as Record<string, { pipes?: unknown[] }>;
          const pipes = Object.values(routeArgs).flatMap((arg) => arg.pipes ?? []);
          expect(pipes).toContain(AppParseUUIDPipe);
        }
      }
    });

    it('delegates all 7 controller endpoints to CarePlansService', async () => {
      const mockService = {
        create: jest.fn().mockResolvedValue({ id: CARE_PLAN_ID }),
        findAllByUser: jest.fn().mockResolvedValue({ data: [], meta: {} }),
        findDueByUser: jest.fn().mockResolvedValue({ data: [], meta: {} }),
        findOneByUser: jest.fn().mockResolvedValue({ id: CARE_PLAN_ID, logs: [] }),
        update: jest.fn().mockResolvedValue({ id: CARE_PLAN_ID }),
        remove: jest.fn().mockResolvedValue({ deleted: true }),
        createLog: jest
          .fn()
          .mockResolvedValue({ log: { id: CARE_LOG_ID }, carePlan: { id: CARE_PLAN_ID } }),
      };
      const controller = new CarePlansController(mockService as unknown as CarePlansService);
      const user: JwtUserPayload = { sub: USER_A, email: 'a@test.com', role: UserRole.CUSTOMER };

      await controller.create(user, { productId: PRODUCT_PLANT_ID });
      await controller.findAll(user, { isActive: true, page: 1, limit: 20 });
      await controller.findDue(user, { page: 1, limit: 20 });
      await controller.findOne(user, CARE_PLAN_ID);
      await controller.update(user, CARE_PLAN_ID, { nickname: 'New' });
      await controller.remove(user, CARE_PLAN_ID_2);
      await controller.createLog(user, CARE_PLAN_ID, { actionType: CareActionType.WATER });

      expect(mockService.create).toHaveBeenCalledWith(USER_A, { productId: PRODUCT_PLANT_ID });
      expect(mockService.findAllByUser).toHaveBeenCalledWith(USER_A, {
        isActive: true,
        page: 1,
        limit: 20,
      });
      expect(mockService.findDueByUser).toHaveBeenCalledWith(USER_A, { page: 1, limit: 20 });
      expect(mockService.findOneByUser).toHaveBeenCalledWith(USER_A, CARE_PLAN_ID);
      expect(mockService.update).toHaveBeenCalledWith(USER_A, CARE_PLAN_ID, { nickname: 'New' });
      expect(mockService.remove).toHaveBeenCalledWith(USER_A, CARE_PLAN_ID_2);
      expect(mockService.createLog).toHaveBeenCalledWith(USER_A, CARE_PLAN_ID, {
        actionType: CareActionType.WATER,
      });
    });

    it('registers CarePlansModule in AppModule and exports CareScheduleService', () => {
      const appImports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) as unknown[];
      expect(appImports).toContain(CarePlansModule);

      const exportsMeta = Reflect.getMetadata(
        MODULE_METADATA.EXPORTS,
        CarePlansModule,
      ) as unknown[];
      expect(exportsMeta).toContain(CareScheduleService);
    });
  });
});
