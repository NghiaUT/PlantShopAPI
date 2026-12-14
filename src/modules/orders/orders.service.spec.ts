import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { GUARDS_METADATA, ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  getMetadataArgsStorage,
  type DataSource,
  type EntityManager,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PG_ENUM_NAMES,
  ProductSize,
  ProductType,
  UserRole,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { bigintTransformer } from '../../common/transformers/bigint.transformer';
import { type Category } from '../categories/entities/category.entity';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { CustomerOrdersQueryDto } from './dto/customer-orders-query.dto';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import {
  ORDER_ADDRESS_MAX_LENGTH,
  ORDER_CANCEL_REASON_MAX_LENGTH,
  ORDER_RECEIVER_NAME_MAX_LENGTH,
} from './orders.constants';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderPricingService } from './services/order-pricing.service';
import { OrderStateTransitionGuard } from './services/order-state-transition.guard';

const USER_ID = '10000000-0000-4000-8000-000000000001';
const ORDER_ID = '50000000-0000-4000-8000-000000000001';
const ORDER_ITEM_ID_1 = '60000000-0000-4000-8000-000000000001';
const ORDER_ITEM_ID_2 = '60000000-0000-4000-8000-000000000002';
const PRODUCT_ID_A = '30000000-0000-4000-8000-000000000001';
const PRODUCT_ID_B = '30000000-0000-4000-8000-000000000002';
const CATEGORY_ID = '20000000-0000-4000-8000-000000000001';

const NOW = new Date('2026-12-14T02:00:00.000Z');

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
    passwordHash: 'hashed',
    fullName: 'Tên Tài Khoản Gốc',
    role: UserRole.CUSTOMER,
    greenPoints: 100,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function createMockOrderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: ORDER_ITEM_ID_1,
    orderId: ORDER_ID,
    order: {} as Order,
    productId: PRODUCT_ID_A,
    product: {} as Product,
    productName: 'Cây Monstera Deliciosa',
    productType: ProductType.PLANT,
    size: ProductSize.LARGE,
    unitPrice: 200_000,
    quantity: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function createMockOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: ORDER_ID,
    userId: USER_ID,
    user: createMockUser(),
    receiverName: 'Nguyễn Văn Nhận',
    phone: '0912345678',
    address: '123 Đường Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
    paymentMethod: PaymentMethod.COD,
    orderStatus: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.UNPAID,
    subtotal: 200_000,
    shippingFee: 50_000,
    usedPoints: 0,
    discountAmount: 0,
    earnedPoints: 10,
    totalAmount: 250_000,
    isPointsAwarded: false,
    cancelReason: null,
    cancelledBy: null,
    vnpTxnRef: null,
    vnpTransactionNo: null,
    vnpPayDate: null,
    paymentExpiresAt: null,
    items: [createMockOrderItem()],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function createValidCreateOrderPayload(overrides: Record<string, unknown> = {}) {
  return {
    items: [{ productId: PRODUCT_ID_A, quantity: 1 }],
    receiverName: 'Nguyễn Văn Nhận',
    phone: '0912345678',
    address: '123 Đường Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
    ...overrides,
  };
}

function mockTransaction(mockManager: EntityManager): jest.Mock {
  return jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
    cb(mockManager),
  );
}

function createServiceHarness() {
  const orderRepository = {
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const pricingService = new OrderPricingService();
  const transitionGuard = new OrderStateTransitionGuard();

  const service = new OrdersService(
    orderRepository as unknown as Repository<Order>,
    dataSource as unknown as DataSource,
    pricingService,
    transitionGuard,
  );

  return { service, orderRepository, dataSource, pricingService, transitionGuard };
}

function createOrderListQb(orders: Order[], total: number) {
  const qb = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getManyAndCount: jest.fn().mockResolvedValue([orders, total]),
  };
  return qb;
}

function createProductCheckQb(product: Product | null) {
  return {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(product),
  };
}

function createUpdateQb(affected: number) {
  const qb = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    returning: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected, raw: [] }),
  };
  return qb;
}

describe('OrdersModule — Customer COD (T-114)', () => {
  describe('Entity metadata (Order & OrderItem)', () => {
    it('nên ánh xạ bảng orders với 4 cột bigint dùng bigintTransformer, enum chuẩn và quan hệ đúng', () => {
      const storage = getMetadataArgsStorage();
      const table = storage.tables.find((t) => t.target === Order);
      expect(table?.name).toBe('orders');

      const columns = storage.columns.filter((c) => c.target === Order);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      for (const moneyCol of ['subtotal', 'shippingFee', 'discountAmount', 'totalAmount']) {
        expect(columnMap.get(moneyCol)?.options.type).toBe('bigint');
        expect(columnMap.get(moneyCol)?.options.transformer).toBe(bigintTransformer);
      }

      expect(columnMap.get('paymentMethod')?.options.enumName).toBe(PG_ENUM_NAMES.PAYMENT_METHOD);
      expect(columnMap.get('paymentMethod')?.options.default).toBe(PaymentMethod.COD);
      expect(columnMap.get('orderStatus')?.options.enumName).toBe(PG_ENUM_NAMES.ORDER_STATUS);
      expect(columnMap.get('orderStatus')?.options.default).toBe(OrderStatus.PENDING);
      expect(columnMap.get('paymentStatus')?.options.enumName).toBe(PG_ENUM_NAMES.PAYMENT_STATUS);
      expect(columnMap.get('paymentStatus')?.options.default).toBe(PaymentStatus.UNPAID);
      expect(columnMap.get('cancelledBy')?.options.enumName).toBe(PG_ENUM_NAMES.CANCELLED_BY);
      expect(columnMap.get('cancelledBy')?.options.nullable).toBe(true);

      expect(columnMap.get('usedPoints')?.options.default).toBe(0);
      expect(columnMap.get('discountAmount')?.options.default).toBe(0);
      expect(columnMap.get('earnedPoints')?.options.default).toBe(0);
      expect(columnMap.get('isPointsAwarded')?.options.default).toBe(false);
      expect(columnMap.get('vnpTxnRef')?.options.unique).toBe(true);
      expect(columnMap.get('vnpTxnRef')?.options.nullable).toBe(true);
      expect(columnMap.get('vnpTxnRef')?.options.length).toBe(32);

      const relations = storage.relations.filter((r) => r.target === Order);
      const userRel = relations.find((r) => r.propertyName === 'user');
      const itemsRel = relations.find((r) => r.propertyName === 'items');
      expect(userRel?.options.onDelete).toBe('RESTRICT');
      expect(itemsRel?.relationType).toBe('one-to-many');
    });

    it('nên ánh xạ bảng order_items với snapshot columns và ràng buộc FK CASCADE/RESTRICT', () => {
      const storage = getMetadataArgsStorage();
      const table = storage.tables.find((t) => t.target === OrderItem);
      expect(table?.name).toBe('order_items');

      const columns = storage.columns.filter((c) => c.target === OrderItem);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('productName')?.options.length).toBe(200);
      expect(columnMap.get('productType')?.options.enumName).toBe(PG_ENUM_NAMES.PRODUCT_TYPE);
      expect(columnMap.get('size')?.options.enumName).toBe(PG_ENUM_NAMES.PRODUCT_SIZE);
      expect(columnMap.get('size')?.options.nullable).toBe(true);
      expect(columnMap.get('unitPrice')?.options.type).toBe('integer');
      expect(columnMap.get('quantity')?.options.type).toBe('integer');

      const relations = storage.relations.filter((r) => r.target === OrderItem);
      expect(relations.find((r) => r.propertyName === 'order')?.options.onDelete).toBe('CASCADE');
      expect(relations.find((r) => r.propertyName === 'product')?.options.onDelete).toBe(
        'RESTRICT',
      );
    });
  });

  describe('DTO validation', () => {
    describe('CreateOrderDto', () => {
      it('nên chấp nhận payload COD hợp lệ với mặc định paymentMethod=COD và usedPoints=0', () => {
        const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload());
        expect(dto.paymentMethod).toBe(PaymentMethod.COD);
        expect(dto.usedPoints).toBe(0);
        expect(validateSync(dto)).toHaveLength(0);
      });

      it('nên trim receiverName, phone và address và từ chối chuỗi chỉ gồm khoảng trắng', () => {
        const valid = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            receiverName: '  Nguyễn Văn A  ',
            phone: '  0912345678  ',
            address: '  123 Đường A  ',
          }),
        );
        expect(valid.receiverName).toBe('Nguyễn Văn A');
        expect(valid.phone).toBe('0912345678');
        expect(valid.address).toBe('123 Đường A');
        expect(validateSync(valid)).toHaveLength(0);

        const blank = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            receiverName: '   ',
            address: '   ',
          }),
        );
        const fields = validateSync(blank).map((e) => e.property);
        expect(fields).toContain('receiverName');
        expect(fields).toContain('address');
      });

      it('nên từ chối items rỗng, vượt quá 20 dòng hoặc không phải mảng', () => {
        const empty = plainToInstance(CreateOrderDto, createValidCreateOrderPayload({ items: [] }));
        expect(validateSync(empty).map((e) => e.property)).toContain('items');

        const tooMany = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            items: Array.from({ length: 21 }, (_, idx) => ({
              productId: `30000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
              quantity: 1,
            })),
          }),
        );
        expect(validateSync(tooMany).map((e) => e.property)).toContain('items');

        const notArray = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({ items: 'invalid' }),
        );
        expect(validateSync(notArray).map((e) => e.property)).toContain('items');
      });

      it.each([0, -1, 100, 1.5])('nên từ chối quantity không hợp lệ (%s)', (quantity) => {
        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            items: [{ productId: PRODUCT_ID_A, quantity }],
          }),
        );
        expect(validateSync(dto)).not.toHaveLength(0);
      });

      it('nên từ chối item có productId không phải UUID', () => {
        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            items: [{ productId: 'not-a-uuid', quantity: 1 }],
          }),
        );
        expect(validateSync(dto)).not.toHaveLength(0);
      });

      it('nên cho phép trùng productId ở tầng DTO để service ném 400 DUPLICATE_ORDER_ITEM', () => {
        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            items: [
              { productId: PRODUCT_ID_A, quantity: 1 },
              { productId: PRODUCT_ID_A, quantity: 2 },
            ],
          }),
        );
        expect(validateSync(dto)).toHaveLength(0);
      });

      it.each([
        '0321234567',
        '0561234567',
        '0701234567',
        '0811234567',
        '0981234567',
        '+84321234567',
        '+84561234567',
        '+84701234567',
        '+84811234567',
        '+84981234567',
      ])('nên chấp nhận số điện thoại di động VN hợp lệ: %s', (phone) => {
        const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload({ phone }));
        expect(validateSync(dto)).toHaveLength(0);
      });

      it.each([
        '0123456789',
        '0241234567',
        '0412345678',
        '0612345678',
        '091234567',
        '09123456789',
        '+84123456789',
        '09123abcde',
      ])('nên từ chối số điện thoại sai định dạng: %s', (phone) => {
        const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload({ phone }));
        expect(validateSync(dto).map((e) => e.property)).toContain('phone');
      });

      it('nên từ chối receiverName > 100, address > 500, paymentMethod ngoài enum, usedPoints âm/thập phân', () => {
        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({
            receiverName: 'a'.repeat(ORDER_RECEIVER_NAME_MAX_LENGTH + 1),
            address: 'b'.repeat(ORDER_ADDRESS_MAX_LENGTH + 1),
            paymentMethod: 'MOMO',
            usedPoints: -1,
          }),
        );
        const props = validateSync(dto).map((e) => e.property);
        expect(props).toEqual(
          expect.arrayContaining(['receiverName', 'address', 'paymentMethod', 'usedPoints']),
        );

        const floatPoints = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({ usedPoints: 1.5 }),
        );
        expect(validateSync(floatPoints).map((e) => e.property)).toContain('usedPoints');
      });

      it.each([
        ['userId', USER_ID],
        ['orderStatus', OrderStatus.DELIVERED],
        ['paymentStatus', PaymentStatus.PAID],
        ['subtotal', 1],
        ['shippingFee', 0],
        ['discountAmount', 100_000],
        ['totalAmount', 1],
        ['earnedPoints', 999],
        ['isPointsAwarded', true],
        ['cancelledBy', CancelledBy.ADMIN],
        ['cancelReason', 'hack'],
      ])(
        'nên chặn mass assignment trường nhạy cảm "%s" qua global ValidationPipe',
        async (field, value) => {
          const pipe = createGlobalValidationPipe();
          const err = await expectAppError(
            () =>
              pipe.transform(createValidCreateOrderPayload({ [field]: value }), {
                type: 'body',
                metatype: CreateOrderDto,
              }),
            HttpStatus.BAD_REQUEST,
            ERROR_CODES.VALIDATION_ERROR,
          );
          expect(err.details).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
        },
      );
    });

    describe('CustomerOrdersQueryDto', () => {
      it('nên áp dụng mặc định page=1, limit=20 và chấp nhận lọc orderStatus hợp lệ', () => {
        const dto = plainToInstance(CustomerOrdersQueryDto, { orderStatus: OrderStatus.PENDING });
        expect(dto.page).toBe(1);
        expect(dto.limit).toBe(20);
        expect(dto.orderStatus).toBe(OrderStatus.PENDING);
        expect(validateSync(dto)).toHaveLength(0);
      });

      it('nên từ chối orderStatus ngoài enum, page < 1 hoặc limit > 50', () => {
        const dto = plainToInstance(CustomerOrdersQueryDto, {
          orderStatus: 'UNKNOWN',
          page: 0,
          limit: 51,
        });
        const props = validateSync(dto).map((e) => e.property);
        expect(props).toEqual(expect.arrayContaining(['orderStatus', 'page', 'limit']));
      });
    });

    describe('CancelOrderDto', () => {
      it('nên chấp nhận body rỗng và body undefined qua global ValidationPipe', async () => {
        const dto = plainToInstance(CancelOrderDto, {});
        expect(validateSync(dto)).toHaveLength(0);

        const pipe = createGlobalValidationPipe();
        const transformed = (await pipe.transform(undefined, {
          type: 'body',
          metatype: CancelOrderDto,
        })) as CancelOrderDto;
        expect(transformed).toBeInstanceOf(CancelOrderDto);
      });

      it('nên trim cancelReason, chấp nhận đúng 500 ký tự và từ chối 501 ký tự', () => {
        const trimmed = plainToInstance(CancelOrderDto, {
          cancelReason: '  Đổi ý không mua  ',
        });
        expect(trimmed.cancelReason).toBe('Đổi ý không mua');
        expect(validateSync(trimmed)).toHaveLength(0);

        const exactMax = plainToInstance(CancelOrderDto, {
          cancelReason: 'a'.repeat(ORDER_CANCEL_REASON_MAX_LENGTH),
        });
        expect(validateSync(exactMax)).toHaveLength(0);

        const tooLong = plainToInstance(CancelOrderDto, {
          cancelReason: 'a'.repeat(ORDER_CANCEL_REASON_MAX_LENGTH + 1),
        });
        expect(validateSync(tooLong).map((e) => e.property)).toContain('cancelReason');
      });
    });
  });

  describe('OrdersService.createCustomerOrder', () => {
    it('nên từ chối paymentMethod !== COD ở Phase 1 (400 VALIDATION_ERROR) và không mở transaction', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên từ chối usedPoints > 0 ở Phase 1 (400 VALIDATION_ERROR) và không mở transaction', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload({ usedPoints: 5 }));

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên ném 400 DUPLICATE_ORDER_ITEM khi có productId trùng và không mở transaction', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [
            { productId: PRODUCT_ID_A, quantity: 1 },
            { productId: PRODUCT_ID_A, quantity: 2 },
          ],
        }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.DUPLICATE_ORDER_ITEM,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên khóa dòng users bằng pessimistic_write và ném 401 UNAUTHORIZED nếu user không tồn tại', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          return {};
        }),
        query: jest.fn(),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload());
      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
        lock: { mode: 'pessimistic_write' },
      });
    });

    it('nên sort bản sao items theo productId ASC trước khi trừ kho và không mutate dto.items gốc', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        save: jest.fn().mockResolvedValue(createMockOrder()),
        findOne: jest.fn().mockResolvedValue(createMockOrder()),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([]) };
      const query = jest
        .fn<Promise<unknown>, [string, unknown[]]>()
        .mockResolvedValueOnce([
          [
            {
              id: PRODUCT_ID_A,
              name: 'Cây A',
              price: 300_000,
              product_type: ProductType.PLANT,
              size: ProductSize.SMALL,
            },
          ],
          1,
        ])
        .mockResolvedValueOnce([
          [
            {
              id: PRODUCT_ID_B,
              name: 'Cây B',
              price: 250_000,
              product_type: ProductType.PLANT,
              size: ProductSize.MEDIUM,
            },
          ],
          1,
        ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [
            { productId: PRODUCT_ID_B, quantity: 2 },
            { productId: PRODUCT_ID_A, quantity: 1 },
          ],
        }),
      );

      await service.createCustomerOrder(USER_ID, dto);

      // Mảng gốc không bị thay đổi thứ tự
      expect(dto.items[0].productId).toBe(PRODUCT_ID_B);
      expect(dto.items[1].productId).toBe(PRODUCT_ID_A);

      // SQL trừ kho được gọi theo thứ tự PRODUCT_ID_A -> PRODUCT_ID_B
      expect(query).toHaveBeenCalledTimes(2);
      expect(query.mock.calls[0][1]).toEqual([1, PRODUCT_ID_A]);
      expect(query.mock.calls[1][1]).toEqual([2, PRODUCT_ID_B]);
    });

    it.each([
      {
        name: 'sản phẩm không tồn tại (null)',
        foundProduct: null,
        expectedStatus: HttpStatus.BAD_REQUEST,
        expectedCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
      },
      {
        name: 'sản phẩm đang ẩn (isActive = false)',
        foundProduct: {
          id: PRODUCT_ID_A,
          isActive: false,
          category: { id: CATEGORY_ID, isActive: true } as Category,
        } as Product,
        expectedStatus: HttpStatus.BAD_REQUEST,
        expectedCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
      },
      {
        name: 'danh mục đang ẩn (category.isActive = false)',
        foundProduct: {
          id: PRODUCT_ID_A,
          isActive: true,
          category: { id: CATEGORY_ID, isActive: false } as Category,
        } as Product,
        expectedStatus: HttpStatus.BAD_REQUEST,
        expectedCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
      },
      {
        name: 'sản phẩm thiếu category relation',
        foundProduct: {
          id: PRODUCT_ID_A,
          isActive: true,
          category: undefined as unknown as Category,
        } as Product,
        expectedStatus: HttpStatus.BAD_REQUEST,
        expectedCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
      },
      {
        name: 'sản phẩm khả dụng nhưng thiếu tồn kho',
        foundProduct: {
          id: PRODUCT_ID_A,
          isActive: true,
          category: { id: CATEGORY_ID, isActive: true } as Category,
        } as Product,
        expectedStatus: HttpStatus.CONFLICT,
        expectedCode: ERROR_CODES.INSUFFICIENT_STOCK,
      },
    ])(
      'nên ném $expectedCode kèm details.productId khi trừ kho thất bại ($name)',
      async ({ foundProduct, expectedStatus, expectedCode }) => {
        const { service, dataSource } = createServiceHarness();
        const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
        const productRepo = {
          createQueryBuilder: jest.fn().mockReturnValue(createProductCheckQb(foundProduct)),
        };
        const orderRepo = { save: jest.fn(), findOne: jest.fn() };
        const orderItemRepo = { save: jest.fn() };
        const query = jest.fn().mockResolvedValue([[], 0]);

        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === User) return userRepo;
            if (entity === Product) return productRepo;
            if (entity === Order) return orderRepo;
            if (entity === OrderItem) return orderItemRepo;
            return {};
          }),
          query,
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload());
        const err = await expectAppError(
          () => service.createCustomerOrder(USER_ID, dto),
          expectedStatus,
          expectedCode,
        );
        expect(err.details).toEqual({ productId: PRODUCT_ID_A });
        expect(orderRepo.save).not.toHaveBeenCalled();
        expect(orderItemRepo.save).not.toHaveBeenCalled();
      },
    );

    it('nên ném 409 INSUFFICIENT_STOCK ở item thứ 2 và không lưu đơn để transaction rollback (IT-02)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(
          createProductCheckQb({
            id: PRODUCT_ID_B,
            isActive: true,
            category: { id: CATEGORY_ID, isActive: true } as Category,
          } as Product),
        ),
      };
      const orderRepo = { save: jest.fn(), findOne: jest.fn() };
      const orderItemRepo = { save: jest.fn() };
      const query = jest
        .fn<Promise<unknown>, [string, unknown[]]>()
        .mockResolvedValueOnce([
          [
            {
              id: PRODUCT_ID_A,
              name: 'Cây A',
              price: 100_000,
              product_type: ProductType.PLANT,
              size: ProductSize.SMALL,
            },
          ],
          1,
        ])
        .mockResolvedValueOnce([[], 0]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === Product) return productRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [
            { productId: PRODUCT_ID_A, quantity: 2 },
            { productId: PRODUCT_ID_B, quantity: 2 },
          ],
        }),
      );

      const err = await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.CONFLICT,
        ERROR_CODES.INSUFFICIENT_STOCK,
      );
      expect(err.details).toEqual({ productId: PRODUCT_ID_B });
      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(orderItemRepo.save).not.toHaveBeenCalled();
    });

    it('nên tính phí ship 50.000đ cho đơn < 500k có PLANT LARGE, lưu đúng receiverName và snapshot', async () => {
      const { service, dataSource } = createServiceHarness();
      const user = createMockUser({ fullName: 'Tên User Trong DB' });
      const userRepo = { findOne: jest.fn().mockResolvedValue(user) };
      const savedOrderEntity = createMockOrder({
        receiverName: 'Người Nhận Quà',
        subtotal: 200_000,
        shippingFee: 50_000,
        totalAmount: 250_000,
        earnedPoints: 10,
      });
      const orderRepo = {
        save: jest.fn().mockResolvedValue(savedOrderEntity),
        findOne: jest.fn().mockResolvedValue(savedOrderEntity),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([]) };
      const query = jest.fn().mockResolvedValueOnce([
        [
          {
            id: PRODUCT_ID_A,
            name: 'Cây Monstera Deliciosa',
            price: 200_000,
            product_type: ProductType.PLANT,
            size: ProductSize.LARGE,
          },
        ],
        1,
      ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          receiverName: 'Người Nhận Quà',
          items: [{ productId: PRODUCT_ID_A, quantity: 1 }],
        }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto);

      expect(orderRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          receiverName: 'Người Nhận Quà',
          phone: '0912345678',
          address: '123 Đường Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
          subtotal: 200_000,
          shippingFee: 50_000,
          usedPoints: 0,
          discountAmount: 0,
          earnedPoints: 10,
          totalAmount: 250_000,
          isPointsAwarded: false,
          cancelReason: null,
          cancelledBy: null,
          vnpTxnRef: null,
          vnpTransactionNo: null,
          vnpPayDate: null,
          paymentExpiresAt: null,
        }),
      );

      expect(orderItemRepo.save).toHaveBeenCalledWith([
        {
          orderId: ORDER_ID,
          productId: PRODUCT_ID_A,
          productName: 'Cây Monstera Deliciosa',
          productType: ProductType.PLANT,
          size: ProductSize.LARGE,
          unitPrice: 200_000,
          quantity: 1,
        },
      ]);

      // Whitelist response không lộ cột nội bộ
      expect(result.receiverName).toBe('Người Nhận Quà');
      expect(result.totalAmount).toBe(250_000);
      expect(result.items).toHaveLength(1);
      expect('isPointsAwarded' in result).toBe(false);
      expect('vnpTxnRef' in result).toBe(false);
      expect('vnpTransactionNo' in result).toBe(false);
      expect('vnpPayDate' in result).toBe(false);
    });

    it('nên miễn phí ship (0đ) cho đơn subtotal >= 500.000đ dù có PLANT LARGE', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const savedOrderEntity = createMockOrder({
        subtotal: 600_000,
        shippingFee: 0,
        totalAmount: 600_000,
        earnedPoints: 30,
      });
      const orderRepo = {
        save: jest.fn().mockResolvedValue(savedOrderEntity),
        findOne: jest.fn().mockResolvedValue(savedOrderEntity),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([]) };
      const query = jest.fn().mockResolvedValueOnce([
        [
          {
            id: PRODUCT_ID_A,
            name: 'Cây Bàng Singapore',
            price: 300_000,
            product_type: ProductType.PLANT,
            size: ProductSize.LARGE,
          },
        ],
        1,
      ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [{ productId: PRODUCT_ID_A, quantity: 2 }],
        }),
      );

      await service.createCustomerOrder(USER_ID, dto);

      expect(orderRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          subtotal: 600_000,
          shippingFee: 0,
          totalAmount: 600_000,
          earnedPoints: 30,
        }),
      );
    });

    it('nên ném lỗi khi không đọc lại được đơn hàng sau khi tạo', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        save: jest.fn().mockResolvedValue(createMockOrder()),
        findOne: jest.fn().mockResolvedValue(null),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([]) };
      const query = jest.fn().mockResolvedValueOnce([
        [
          {
            id: PRODUCT_ID_A,
            name: 'Cây A',
            price: 100_000,
            product_type: ProductType.PLANT,
            size: ProductSize.SMALL,
          },
        ],
        1,
      ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload());
      await expect(service.createCustomerOrder(USER_ID, dto)).rejects.toThrow(
        'Order not found after creation',
      );
    });
  });

  describe('OrdersService.findAllByCustomer', () => {
    it('nên lọc cứng theo userId, sắp xếp createdAt DESC / id ASC và trả meta phân trang', async () => {
      const { service, orderRepository } = createServiceHarness();
      const order = createMockOrder();
      const qb = createOrderListQb([order], 25);
      orderRepository.createQueryBuilder.mockReturnValue(qb);

      const query = plainToInstance(CustomerOrdersQueryDto, { page: 2, limit: 10 });
      const result = await service.findAllByCustomer(USER_ID, query);

      expect(qb.where).toHaveBeenCalledWith('order.userId = :userId', { userId: USER_ID });
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.orderBy).toHaveBeenCalledWith('order.createdAt', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('order.id', 'ASC');
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 25,
        totalPages: 3,
      });
    });

    it('nên áp dụng filter orderStatus tùy chọn và trả totalPages=0 khi không có đơn nào', async () => {
      const { service, orderRepository } = createServiceHarness();
      const qb = createOrderListQb([], 0);
      orderRepository.createQueryBuilder.mockReturnValue(qb);

      const query = plainToInstance(CustomerOrdersQueryDto, {
        orderStatus: OrderStatus.DELIVERED,
      });
      const result = await service.findAllByCustomer(USER_ID, query);

      expect(qb.andWhere).toHaveBeenCalledWith('order.orderStatus = :orderStatus', {
        orderStatus: OrderStatus.DELIVERED,
      });
      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({
        page: 1,
        limit: 20,
        totalItems: 0,
        totalPages: 0,
      });
    });
  });

  describe('OrdersService.findOneByCustomer', () => {
    it('nên trả chi tiết đơn hàng kèm snapshot items khi thuộc user hiện tại', async () => {
      const { service, orderRepository } = createServiceHarness();
      const order = createMockOrder();
      orderRepository.findOne.mockResolvedValue(order);

      const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

      expect(orderRepository.findOne).toHaveBeenCalledWith({
        where: { id: ORDER_ID, userId: USER_ID },
        relations: { items: true },
      });
      expect(result.id).toBe(ORDER_ID);
      expect(result.items).toEqual([
        {
          id: ORDER_ITEM_ID_1,
          productId: PRODUCT_ID_A,
          productName: 'Cây Monstera Deliciosa',
          productType: ProductType.PLANT,
          size: ProductSize.LARGE,
          unitPrice: 200_000,
          quantity: 1,
        },
      ]);
    });

    it('nên trả items rỗng khi relation items là undefined', async () => {
      const { service, orderRepository } = createServiceHarness();
      orderRepository.findOne.mockResolvedValue(
        createMockOrder({ items: undefined as unknown as OrderItem[] }),
      );

      const result = await service.findOneByCustomer(USER_ID, ORDER_ID);
      expect(result.items).toEqual([]);
    });

    it('nên ném 404 NOT_FOUND (không phải 403) khi đơn không tồn tại hoặc thuộc user khác (ADR-013)', async () => {
      const { service, orderRepository } = createServiceHarness();
      orderRepository.findOne.mockResolvedValue(null);

      await expectAppError(
        () => service.findOneByCustomer(USER_ID, ORDER_ID),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });

  describe('OrdersService.cancelByCustomer', () => {
    it('nên ném 404 NOT_FOUND khi đơn không tồn tại hoặc thuộc user khác (ADR-013)', async () => {
      const { service, dataSource } = createServiceHarness();
      const orderRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.cancelByCustomer(USER_ID, ORDER_ID, {}),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it.each([
      [PaymentMethod.COD, OrderStatus.CONFIRMED, PaymentStatus.UNPAID],
      [PaymentMethod.COD, OrderStatus.SHIPPING, PaymentStatus.UNPAID],
      [PaymentMethod.COD, OrderStatus.DELIVERED, PaymentStatus.PAID],
      [PaymentMethod.COD, OrderStatus.CANCELLED, PaymentStatus.UNPAID],
      [PaymentMethod.VNPAY, OrderStatus.PENDING, PaymentStatus.PAID],
      [PaymentMethod.VNPAY, OrderStatus.CONFIRMED, PaymentStatus.PAID],
      [PaymentMethod.VNPAY, OrderStatus.CANCELLED, PaymentStatus.FAILED],
    ])(
      'nên ném 409 INVALID_ORDER_TRANSITION khi khách hủy %s ở (%s, %s)',
      async (paymentMethod, orderStatus, paymentStatus) => {
        const { service, dataSource } = createServiceHarness();
        const order = createMockOrder({ paymentMethod, orderStatus, paymentStatus });
        const orderRepo = {
          findOne: jest.fn().mockResolvedValue(order),
          createQueryBuilder: jest.fn(),
        };
        const productRepo = { createQueryBuilder: jest.fn() };
        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === Order) return orderRepo;
            if (entity === Product) return productRepo;
            return {};
          }),
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        await expectAppError(
          () => service.cancelByCustomer(USER_ID, ORDER_ID, { cancelReason: 'Đổi ý' }),
          HttpStatus.CONFLICT,
          ERROR_CODES.INVALID_ORDER_TRANSITION,
        );
        expect(orderRepo.createQueryBuilder).not.toHaveBeenCalled();
        expect(productRepo.createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('nên ném 409 INVALID_ORDER_TRANSITION và KHÔNG hoàn kho khi atomic UPDATE affected=0', async () => {
      const { service, dataSource } = createServiceHarness();
      const order = createMockOrder({
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      });
      const orderUpdateQb = createUpdateQb(0);
      const orderRepo = {
        findOne: jest.fn().mockResolvedValue(order),
        createQueryBuilder: jest.fn().mockReturnValue(orderUpdateQb),
      };
      const productRepo = { createQueryBuilder: jest.fn() };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          if (entity === Product) return productRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.cancelByCustomer(USER_ID, ORDER_ID, {}),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
      expect(productRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      { paymentMethod: PaymentMethod.COD, rawReason: '  Đổi ý  ', expectedReason: 'Đổi ý' },
      { paymentMethod: PaymentMethod.VNPAY, rawReason: '   ', expectedReason: null },
      { paymentMethod: PaymentMethod.COD, rawReason: undefined, expectedReason: null },
    ])(
      'nên hủy $paymentMethod PENDING/UNPAID thành công, chuẩn hóa cancelReason và hoàn kho theo productId ASC với setParameter(qty)',
      async ({ paymentMethod, rawReason, expectedReason }) => {
        const { service, dataSource } = createServiceHarness();
        const existingOrder = createMockOrder({
          paymentMethod,
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
          items: [
            createMockOrderItem({ id: ORDER_ITEM_ID_2, productId: PRODUCT_ID_B, quantity: 3 }),
            createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID_A, quantity: 2 }),
          ],
        });
        const cancelledOrder = createMockOrder({
          ...existingOrder,
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.UNPAID,
          cancelledBy: CancelledBy.CUSTOMER,
          cancelReason: expectedReason,
        });

        const orderUpdateQb = createUpdateQb(1);
        const productUpdateQbA = createUpdateQb(1);
        const productUpdateQbB = createUpdateQb(1);

        const orderRepo = {
          findOne: jest
            .fn()
            .mockResolvedValueOnce(existingOrder)
            .mockResolvedValueOnce(cancelledOrder),
          createQueryBuilder: jest.fn().mockReturnValue(orderUpdateQb),
        };
        const productRepo = {
          createQueryBuilder: jest
            .fn()
            .mockReturnValueOnce(productUpdateQbA)
            .mockReturnValueOnce(productUpdateQbB),
        };
        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === Order) return orderRepo;
            if (entity === Product) return productRepo;
            return {};
          }),
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const result = await service.cancelByCustomer(USER_ID, ORDER_ID, {
          cancelReason: rawReason,
        });

        expect(orderUpdateQb.set).toHaveBeenCalledWith({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.UNPAID,
          cancelledBy: CancelledBy.CUSTOMER,
          cancelReason: expectedReason,
        });
        expect(orderUpdateQb.where).toHaveBeenCalledWith('id = :orderId', { orderId: ORDER_ID });
        expect(orderUpdateQb.andWhere).toHaveBeenCalledWith('user_id = :userId', {
          userId: USER_ID,
        });
        expect(orderUpdateQb.andWhere).toHaveBeenCalledWith('order_status = :guardOrderStatus', {
          guardOrderStatus: OrderStatus.PENDING,
        });
        expect(orderUpdateQb.andWhere).toHaveBeenCalledWith(
          'payment_status = :guardPaymentStatus',
          { guardPaymentStatus: PaymentStatus.UNPAID },
        );

        // Hoàn kho theo thứ tự PRODUCT_ID_A (qty=2) -> PRODUCT_ID_B (qty=3) và có bind :qty
        expect(productRepo.createQueryBuilder).toHaveBeenCalledTimes(2);
        expect(productUpdateQbA.where).toHaveBeenCalledWith('id = :id', { id: PRODUCT_ID_A });
        expect(productUpdateQbA.setParameter).toHaveBeenCalledWith('qty', 2);
        expect(productUpdateQbB.where).toHaveBeenCalledWith('id = :id', { id: PRODUCT_ID_B });
        expect(productUpdateQbB.setParameter).toHaveBeenCalledWith('qty', 3);

        expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
        expect(result.cancelledBy).toBe(CancelledBy.CUSTOMER);
        expect(result.cancelReason).toBe(expectedReason);
      },
    );

    it('nên ném lỗi khi không đọc lại được đơn hàng sau khi cập nhật hủy', async () => {
      const { service, dataSource } = createServiceHarness();
      const existingOrder = createMockOrder();
      const orderRepo = {
        findOne: jest.fn().mockResolvedValueOnce(existingOrder).mockResolvedValueOnce(null),
        createQueryBuilder: jest.fn().mockReturnValue(createUpdateQb(1)),
      };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(createUpdateQb(1)),
      };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          if (entity === Product) return productRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await expect(service.cancelByCustomer(USER_ID, ORDER_ID, {})).rejects.toThrow(
        'Order not found after update',
      );
    });
  });

  describe('OrdersController', () => {
    it('nên gắn @Roles(UserRole.CUSTOMER), không @Public() và không gắn ThrottlerGuard (NFR-002)', () => {
      expect(Reflect.getMetadata(ROLES_KEY, OrdersController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, OrdersController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, OrdersController)).toBeUndefined();

      for (const methodName of ['create', 'findAll', 'findOne', 'cancel'] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(OrdersController.prototype, methodName);
        const handler = descriptor?.value as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }
    });

    it('nên gắn AppParseUUIDPipe cho route param :id trên findOne và cancel', () => {
      for (const methodName of ['findOne', 'cancel'] as const) {
        const argsMeta = Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          OrdersController,
          methodName,
        ) as Record<string, { data?: string; pipes?: unknown[] }>;
        const idArg = Object.values(argsMeta).find((arg) => arg.data === 'id');
        expect(idArg?.pipes).toContain(AppParseUUIDPipe);
      }
    });

    it('nên delegate create, findAll, findOne, cancel xuống OrdersService với currentUser.sub', async () => {
      const mockService = {
        createCustomerOrder: jest.fn().mockResolvedValue({ id: ORDER_ID }),
        findAllByCustomer: jest.fn().mockResolvedValue({ data: [], meta: {} }),
        findOneByCustomer: jest.fn().mockResolvedValue({ id: ORDER_ID }),
        cancelByCustomer: jest.fn().mockResolvedValue({ id: ORDER_ID }),
      };
      const controller = new OrdersController(mockService as unknown as OrdersService);
      const user: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };
      const createDto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload());
      const queryDto = plainToInstance(CustomerOrdersQueryDto, {});
      const cancelDto = plainToInstance(CancelOrderDto, { cancelReason: 'Đổi ý' });

      await controller.create(user, createDto);
      await controller.findAll(user, queryDto);
      await controller.findOne(user, ORDER_ID);
      await controller.cancel(user, ORDER_ID, cancelDto);

      expect(mockService.createCustomerOrder).toHaveBeenCalledWith(USER_ID, createDto);
      expect(mockService.findAllByCustomer).toHaveBeenCalledWith(USER_ID, queryDto);
      expect(mockService.findOneByCustomer).toHaveBeenCalledWith(USER_ID, ORDER_ID);
      expect(mockService.cancelByCustomer).toHaveBeenCalledWith(USER_ID, ORDER_ID, cancelDto);
    });
  });
});
