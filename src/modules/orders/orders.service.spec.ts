import 'reflect-metadata';
import { HttpStatus, RequestMethod } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { type EventEmitter2 } from '@nestjs/event-emitter';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  getMetadataArgsStorage,
  In,
  type DataSource,
  type EntityManager,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  type AuthContext,
  type JwtUserPayload,
} from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import {
  AgentScope,
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PG_ENUM_NAMES,
  ProductSize,
  ProductType,
  ReviewStatus,
  ShoppingPlanStatus,
  UserRole,
} from '../../common/enums/database.enums';
import { ORDER_PLACED_BY_AGENT_EVENT } from '../../common/events/order-placed-by-agent.event';
import { AppException } from '../../common/exceptions/app.exception';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { bigintTransformer } from '../../common/transformers/bigint.transformer';
import { hmacSha512Hex } from '../../common/utils/crypto.util';
import { AgentToken } from '../agent-tokens/entities/agent-token.entity';
import { type Category } from '../categories/entities/category.entity';
import { Product } from '../products/entities/product.entity';
import { type Review } from '../reviews/entities/review.entity';
import { ShoppingPlanItem } from '../shopping-plans/entities/shopping-plan-item.entity';
import { ShoppingPlan } from '../shopping-plans/entities/shopping-plan.entity';
import { User } from '../users/entities/user.entity';
import { AdminOrdersController } from './admin-orders.controller';
import { AdminOrdersQueryDto } from './dto/admin-orders-query.dto';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { CustomerOrdersQueryDto } from './dto/customer-orders-query.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import {
  ORDER_ADDRESS_MAX_LENGTH,
  ORDER_CANCEL_REASON_MAX_LENGTH,
  ORDER_RECEIVER_NAME_MAX_LENGTH,
  VNPAY_EXPIRE_MINUTES,
  VNPAY_MAX_PENDING_ORDERS,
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
const SHOPPING_PLAN_ID = '70000000-0000-4000-8000-000000000001';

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
    createdByAgentTokenId: null,
    createdByAgentToken: null,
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
  const reviewRepository = {
    find: jest.fn().mockResolvedValue([]),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const pricingService = new OrderPricingService();
  const transitionGuard = new OrderStateTransitionGuard();
  const configService = {
    get: jest.fn(),
    getOrThrow: jest.fn(),
  } as unknown as ConfigService;
  const eventEmitter = {
    emit: jest.fn(),
  } as unknown as EventEmitter2;

  const service = new OrdersService(
    orderRepository as unknown as Repository<Order>,
    reviewRepository as unknown as Repository<Review>,
    dataSource as unknown as DataSource,
    pricingService,
    transitionGuard,
    configService,
    eventEmitter,
  );

  return {
    service,
    orderRepository,
    reviewRepository,
    dataSource,
    pricingService,
    transitionGuard,
    configService,
    eventEmitter,
  };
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
    it('nên cho phép tạo đơn VNPAY và trả kèm paymentUrl trong response tạo đơn (FR-016, BR-018)', async () => {
      const { service, dataSource, configService } = createServiceHarness();
      (configService.getOrThrow as jest.Mock).mockImplementation((key: string) => {
        const map: Record<string, string> = {
          VNP_TMN_CODE: 'PLANTSHOP01',
          VNP_HASH_SECRET: 'VNPAY_SECRET_KEY',
          VNP_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
          VNP_RETURN_URL: 'https://plantshop.local/vnpay-return',
        };
        return map[key];
      });

      const vnpOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
      });
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(vnpOrder),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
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
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto, '10.0.0.5');

      expect(result.paymentMethod).toBe(PaymentMethod.VNPAY);
      expect(result.paymentUrl).toContain('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?');
      expect(result.paymentExpiresAt).toEqual(
        new Date(NOW.getTime() + VNPAY_EXPIRE_MINUTES * 60 * 1000),
      );
    });

    it('nên tính discountAmount, earnedPoints và trừ users.green_points khi tạo đơn với usedPoints > 0 (FR-016, BR-004, BR-006)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userWithPoints = createMockUser({ greenPoints: 100 });
      const createdOrder = createMockOrder({
        subtotal: 520_000,
        shippingFee: 0,
        usedPoints: 50,
        discountAmount: 50_000,
        earnedPoints: 23,
        totalAmount: 470_000,
        isPointsAwarded: false,
      });

      const userUpdateQb = createUpdateQb(1);
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(userWithPoints),
        createQueryBuilder: jest.fn().mockReturnValue(userUpdateQb),
      };
      const orderRepo = {
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(createdOrder),
      };
      const orderItemRepo = {
        save: jest.fn().mockResolvedValue([
          createMockOrderItem({
            unitPrice: 260_000,
            quantity: 2,
          }),
        ]),
      };
      const query = jest.fn().mockResolvedValueOnce([
        [
          {
            id: PRODUCT_ID_A,
            name: 'Cây Monstera Deliciosa',
            price: 260_000,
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
          usedPoints: 50,
        }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto);

      expect(userRepo.findOne).toHaveBeenCalledWith({
        where: { id: USER_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      const setPayload = userUpdateQb.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" - :usedPoints');
      expect(userUpdateQb.where).toHaveBeenCalledWith('id = :userId', { userId: USER_ID });
      expect(userUpdateQb.andWhere).toHaveBeenCalledWith('green_points >= :usedPoints', {
        usedPoints: 50,
      });
      expect(orderRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          subtotal: 520_000,
          shippingFee: 0,
          usedPoints: 50,
          discountAmount: 50_000,
          earnedPoints: 23,
          totalAmount: 470_000,
          isPointsAwarded: false,
        }),
      );
      expect(result.usedPoints).toBe(50);
      expect(result.discountAmount).toBe(50_000);
      expect(result.earnedPoints).toBe(23);
      expect(result.totalAmount).toBe(470_000);
    });

    it('nên ném 400 POINTS_EXCEED_LIMIT khi usedPoints > Math.floor(subtotal / 10000) và không trừ điểm hay lưu đơn (BR-004)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 100 })),
        createQueryBuilder: jest.fn(),
      };
      const orderRepo = {
        save: jest.fn(),
      };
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
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [{ productId: PRODUCT_ID_A, quantity: 1 }],
          usedPoints: 21,
        }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.POINTS_EXCEED_LIMIT,
      );
      expect(userRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(orderRepo.save).not.toHaveBeenCalled();
    });

    it('nên ném 400 POINTS_NOT_ENOUGH khi usedPoints > user.greenPoints hoặc trừ điểm affected !== 1 và không lưu đơn (BR-004)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 10 })),
        createQueryBuilder: jest.fn(),
      };
      const orderRepo = {
        save: jest.fn(),
      };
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
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [{ productId: PRODUCT_ID_A, quantity: 1 }],
          usedPoints: 20,
        }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.POINTS_NOT_ENOUGH,
      );
      expect(userRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(orderRepo.save).not.toHaveBeenCalled();

      // Trường hợp affected === 0 khi UPDATE atomic trừ điểm
      const raceUserUpdateQb = createUpdateQb(0);
      const raceUserRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 100 })),
        createQueryBuilder: jest.fn().mockReturnValue(raceUserUpdateQb),
      };
      const raceQuery = jest.fn().mockResolvedValueOnce([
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
      const raceManager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return raceUserRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
        query: raceQuery,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(raceManager);

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.POINTS_NOT_ENOUGH,
      );
      expect(orderRepo.save).not.toHaveBeenCalled();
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
      expect(dto.items?.[0].productId).toBe(PRODUCT_ID_B);
      expect(dto.items?.[1].productId).toBe(PRODUCT_ID_A);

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
      const orderItemRepo = { save: jest.fn().mockResolvedValue(savedOrderEntity.items) };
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
      const orderItemRepo = { save: jest.fn().mockResolvedValue(savedOrderEntity.items) };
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
          isReviewed: false,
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

    it('nên hoàn 100% order.usedPoints về users.green_points khi khách hủy đơn PENDING/UNPAID (FR-018, BR-007)', async () => {
      const { service, dataSource } = createServiceHarness();
      const existingOrder = createMockOrder({
        usedPoints: 30,
        discountAmount: 30_000,
      });
      const cancelledOrder = createMockOrder({
        usedPoints: 30,
        discountAmount: 30_000,
        orderStatus: OrderStatus.CANCELLED,
        cancelledBy: CancelledBy.CUSTOMER,
        cancelReason: 'Đổi ý',
      });
      const userUpdateQb = createUpdateQb(1);
      const productUpdateQb = createUpdateQb(1);
      const orderRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(existingOrder)
          .mockResolvedValueOnce(cancelledOrder),
        createQueryBuilder: jest.fn().mockReturnValue(createUpdateQb(1)),
      };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(productUpdateQb),
      };
      const userRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(userUpdateQb),
      };
      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          if (entity === Product) return productRepo;
          if (entity === User) return userRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const result = await service.cancelByCustomer(USER_ID, ORDER_ID, {
        cancelReason: 'Đổi ý',
      });

      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      const setPayload = userUpdateQb.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" + :points');
      expect(userUpdateQb.where).toHaveBeenCalledWith('id = :userId', { userId: USER_ID });
      expect(userUpdateQb.setParameter).toHaveBeenCalledWith('points', 30);
      expect(userUpdateQb.execute.mock.invocationCallOrder[0]).toBeLessThan(
        productUpdateQb.execute.mock.invocationCallOrder[0],
      );
      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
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

describe('OrdersModule Admin (T-115)', () => {
  function createAdminUpdateManager(options: {
    initialOrder: Order | null;
    updateOrderAffected?: number;
    restoreProductAffected?: number;
    updateUserAffected?: number;
    refetchedOrder?: Order | null;
  }) {
    const orderUpdateQb = createUpdateQb(options.updateOrderAffected ?? 1);
    const productUpdateQbs: ReturnType<typeof createUpdateQb>[] = [];
    const userUpdateQbs: ReturnType<typeof createUpdateQb>[] = [];

    const orderRepo = {
      findOne: jest
        .fn()
        .mockResolvedValueOnce(options.initialOrder)
        .mockResolvedValueOnce(
          options.refetchedOrder !== undefined ? options.refetchedOrder : options.initialOrder,
        ),
    };

    const productRepo = {
      createQueryBuilder: jest.fn(() => {
        const qb = createUpdateQb(options.restoreProductAffected ?? 1);
        productUpdateQbs.push(qb);
        return qb;
      }),
    };

    const userRepo = {
      createQueryBuilder: jest.fn(() => {
        const qb = createUpdateQb(options.updateUserAffected ?? 1);
        userUpdateQbs.push(qb);
        return qb;
      }),
    };

    const getRepository = jest.fn((entity: unknown) => {
      if (entity === Order) return orderRepo;
      if (entity === Product) return productRepo;
      if (entity === User) return userRepo;
      return {};
    });

    const createQueryBuilder = jest.fn(() => orderUpdateQb);

    const manager = {
      getRepository,
      createQueryBuilder,
    } as unknown as EntityManager;

    return {
      manager,
      orderRepo,
      productRepo,
      userRepo,
      orderUpdateQb,
      productUpdateQbs,
      userUpdateQbs,
      createQueryBuilder,
    };
  }

  describe('AdminOrdersQueryDto', () => {
    it('nên chấp nhận query rỗng và dùng page=1, limit=20 mặc định (FR-019)', () => {
      const dto = plainToInstance(AdminOrdersQueryDto, {});
      expect(dto.page).toBe(1);
      expect(dto.limit).toBe(20);
      expect(dto.orderStatus).toBeUndefined();
      expect(dto.paymentStatus).toBeUndefined();
      expect(dto.paymentMethod).toBeUndefined();
      expect(validateSync(dto)).toHaveLength(0);
    });

    it('nên chấp nhận các enum hợp lệ orderStatus, paymentStatus, paymentMethod kèm page/limit (FR-019)', () => {
      const dto = plainToInstance(AdminOrdersQueryDto, {
        orderStatus: OrderStatus.SHIPPING,
        paymentStatus: PaymentStatus.PAID,
        paymentMethod: PaymentMethod.VNPAY,
        page: '2',
        limit: '10',
      });
      expect(dto.orderStatus).toBe(OrderStatus.SHIPPING);
      expect(dto.paymentStatus).toBe(PaymentStatus.PAID);
      expect(dto.paymentMethod).toBe(PaymentMethod.VNPAY);
      expect(dto.page).toBe(2);
      expect(dto.limit).toBe(10);
      expect(validateSync(dto)).toHaveLength(0);
    });

    it.each([
      { name: 'orderStatus không hợp lệ', query: { orderStatus: 'UNKNOWN' } },
      { name: 'paymentStatus không hợp lệ', query: { paymentStatus: 'CHARGED' } },
      { name: 'paymentMethod không hợp lệ', query: { paymentMethod: 'CASH' } },
      { name: 'page < 1', query: { page: '0' } },
      { name: 'limit > 50', query: { limit: '51' } },
    ])('nên từ chối $name (400 VALIDATION_ERROR)', async ({ query }) => {
      const pipe = createGlobalValidationPipe();
      await expectAppError(
        () => pipe.transform(query, { type: 'query', metatype: AdminOrdersQueryDto }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên từ chối trường không khai báo (vd userId) khi bật forbidNonWhitelisted (400 VALIDATION_ERROR)', async () => {
      const pipe = createGlobalValidationPipe();
      await expectAppError(
        () => pipe.transform({ userId: USER_ID }, { type: 'query', metatype: AdminOrdersQueryDto }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });
  });

  describe('UpdateOrderStatusDto', () => {
    it.each([
      OrderStatus.CONFIRMED,
      OrderStatus.SHIPPING,
      OrderStatus.DELIVERED,
      OrderStatus.PENDING,
    ])('nên chấp nhận status %s không kèm cancelReason (FR-019)', (status) => {
      const dto = plainToInstance(UpdateOrderStatusDto, { status });
      expect(dto.status).toBe(status);
      expect(dto.cancelReason).toBeUndefined();
      expect(validateSync(dto)).toHaveLength(0);
    });

    it.each([
      { name: 'thiếu cancelReason', payload: { status: OrderStatus.CANCELLED } },
      {
        name: 'cancelReason = null',
        payload: { status: OrderStatus.CANCELLED, cancelReason: null },
      },
      {
        name: 'cancelReason chỉ toàn khoảng trắng',
        payload: { status: OrderStatus.CANCELLED, cancelReason: '   ' },
      },
    ])(
      'nên từ chối khi status = CANCELLED và $name (400 VALIDATION_ERROR, BR-021)',
      async ({ payload }) => {
        const pipe = createGlobalValidationPipe();
        await expectAppError(
          () => pipe.transform(payload, { type: 'body', metatype: UpdateOrderStatusDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      },
    );

    it('nên chấp nhận khi status = CANCELLED kèm cancelReason hợp lệ và tự trim khoảng trắng (BR-021)', () => {
      const dto = plainToInstance(UpdateOrderStatusDto, {
        status: OrderStatus.CANCELLED,
        cancelReason: '  Khách từ chối nhận hàng  ',
      });
      expect(dto.cancelReason).toBe('Khách từ chối nhận hàng');
      expect(validateSync(dto)).toHaveLength(0);
    });

    it.each([
      {
        name: 'cancelReason vượt quá 500 ký tự khi CANCELLED',
        payload: {
          status: OrderStatus.CANCELLED,
          cancelReason: 'a'.repeat(ORDER_CANCEL_REASON_MAX_LENGTH + 1),
        },
      },
      {
        name: 'cancelReason vượt quá 500 ký tự khi CONFIRMED',
        payload: {
          status: OrderStatus.CONFIRMED,
          cancelReason: 'a'.repeat(ORDER_CANCEL_REASON_MAX_LENGTH + 1),
        },
      },
      {
        name: 'cancelReason sai kiểu (number) khi CANCELLED',
        payload: {
          status: OrderStatus.CANCELLED,
          cancelReason: 12345,
        },
      },
      {
        name: 'cancelReason sai kiểu (number) khi CONFIRMED',
        payload: {
          status: OrderStatus.CONFIRMED,
          cancelReason: 12345,
        },
      },
    ])('nên từ chối $name (400 VALIDATION_ERROR)', async ({ payload }) => {
      const pipe = createGlobalValidationPipe();
      await expectAppError(
        () => pipe.transform(payload, { type: 'body', metatype: UpdateOrderStatusDto }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên chặn mass assignment khi gửi kèm paymentStatus (400 VALIDATION_ERROR, BR-020)', async () => {
      const pipe = createGlobalValidationPipe();
      await expectAppError(
        () =>
          pipe.transform(
            { status: OrderStatus.CONFIRMED, paymentStatus: PaymentStatus.PAID },
            { type: 'body', metatype: UpdateOrderStatusDto },
          ),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });
  });

  describe('OrdersService.findAllAdmin', () => {
    it('nên trả danh sách toàn bộ đơn hàng không lọc userId, sắp xếp createdAt DESC, id ASC, có skip/take và whitelist (FR-019)', async () => {
      const { service, orderRepository } = createServiceHarness();
      const order = createMockOrder({
        isPointsAwarded: true,
        vnpTxnRef: 'secret-txn-ref',
        vnpTransactionNo: 'secret-txn-no',
        vnpPayDate: '20261214090000',
      });
      const qb = createOrderListQb([order], 25);
      orderRepository.createQueryBuilder.mockReturnValueOnce(qb);

      const result = await service.findAllAdmin(
        plainToInstance(AdminOrdersQueryDto, { page: '2', limit: '10' }),
      );

      expect(qb.where).not.toHaveBeenCalled();
      expect(qb.andWhere).not.toHaveBeenCalled();
      expect(qb.orderBy).toHaveBeenCalledWith('order.createdAt', 'DESC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('order.id', 'ASC');
      expect(qb.skip).toHaveBeenCalledWith(10);
      expect(qb.take).toHaveBeenCalledWith(10);
      expect(result.meta).toEqual({ page: 2, limit: 10, totalItems: 25, totalPages: 3 });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).not.toHaveProperty('isPointsAwarded');
      expect(result.data[0]).not.toHaveProperty('vnpTxnRef');
      expect(result.data[0]).not.toHaveProperty('vnpTransactionNo');
      expect(result.data[0]).not.toHaveProperty('vnpPayDate');
      expect(result.data[0]).not.toHaveProperty('user');
      expect(result.data[0]).not.toHaveProperty('items');
    });

    it('nên áp dụng bộ lọc orderStatus, paymentStatus, paymentMethod đúng tên cột khi được truyền (FR-019)', async () => {
      const { service, orderRepository } = createServiceHarness();
      const qb = createOrderListQb([createMockOrder()], 1);
      orderRepository.createQueryBuilder.mockReturnValueOnce(qb);

      await service.findAllAdmin(
        plainToInstance(AdminOrdersQueryDto, {
          orderStatus: OrderStatus.SHIPPING,
          paymentStatus: PaymentStatus.PAID,
          paymentMethod: PaymentMethod.VNPAY,
          page: '1',
          limit: '20',
        }),
      );

      expect(qb.andWhere).toHaveBeenCalledWith('order.orderStatus = :orderStatus', {
        orderStatus: OrderStatus.SHIPPING,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('order.paymentStatus = :paymentStatus', {
        paymentStatus: PaymentStatus.PAID,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('order.paymentMethod = :paymentMethod', {
        paymentMethod: PaymentMethod.VNPAY,
      });
    });

    it('nên trả pagination meta đúng khi không có đơn hàng phù hợp (FR-019)', async () => {
      const { service, orderRepository } = createServiceHarness();
      const qb = createOrderListQb([], 0);
      orderRepository.createQueryBuilder.mockReturnValueOnce(qb);

      const result = await service.findAllAdmin(plainToInstance(AdminOrdersQueryDto, {}));

      expect(result).toEqual({
        data: [],
        meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      });
    });
  });

  describe('OrdersService.findOneAdmin', () => {
    it('nên trả chi tiết đơn hàng kèm items cho mọi userId và không lộ cột nội bộ (FR-019)', async () => {
      const { service, orderRepository } = createServiceHarness();
      const order = createMockOrder({
        userId: '10000000-0000-4000-8000-000000000099',
        isPointsAwarded: true,
        vnpTxnRef: 'secret-ref',
      });
      orderRepository.findOne.mockResolvedValueOnce(order);

      const result = await service.findOneAdmin(ORDER_ID);

      expect(orderRepository.findOne).toHaveBeenCalledWith({
        where: { id: ORDER_ID },
        relations: { items: true },
      });
      expect(result.id).toBe(ORDER_ID);
      expect(result.items).toHaveLength(1);
      expect(result).not.toHaveProperty('isPointsAwarded');
      expect(result).not.toHaveProperty('vnpTxnRef');
      expect(result).not.toHaveProperty('user');
    });

    it('nên ném 404 NOT_FOUND khi không tìm thấy đơn hàng (FR-019)', async () => {
      const { service, orderRepository } = createServiceHarness();
      orderRepository.findOne.mockResolvedValueOnce(null);

      await expectAppError(
        () => service.findOneAdmin(ORDER_ID),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });

  describe('OrdersService.updateStatusByAdmin', () => {
    it('nên ném 409 INVALID_ORDER_TRANSITION ngay khi status đích là PENDING mà không mở transaction', async () => {
      const { service, dataSource } = createServiceHarness();

      await expectAppError(
        () => service.updateStatusByAdmin(ORDER_ID, { status: OrderStatus.PENDING }),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên ném 404 NOT_FOUND khi không tìm thấy đơn hàng trong transaction (FR-019)', async () => {
      const { service, dataSource } = createServiceHarness();
      const { manager } = createAdminUpdateManager({ initialOrder: null });
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.updateStatusByAdmin(ORDER_ID, { status: OrderStatus.CONFIRMED }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it.each([
      {
        name: 'COD PENDING -> SHIPPING (nhảy cóc)',
        order: createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.SHIPPING },
      },
      {
        name: 'COD CONFIRMED -> DELIVERED (nhảy cóc)',
        order: createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.CONFIRMED,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.DELIVERED },
      },
      {
        name: 'COD SHIPPING đã isPointsAwarded=true -> DELIVERED',
        order: createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.SHIPPING,
          paymentStatus: PaymentStatus.UNPAID,
          isPointsAwarded: true,
        }),
        dto: { status: OrderStatus.DELIVERED },
      },
      {
        name: 'COD DELIVERED -> CANCELLED',
        order: createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.DELIVERED,
          paymentStatus: PaymentStatus.PAID,
        }),
        dto: { status: OrderStatus.CANCELLED, cancelReason: 'Trả hàng' },
      },
      {
        name: 'COD CANCELLED -> CONFIRMED',
        order: createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.CONFIRMED },
      },
      {
        name: 'VNPAY PENDING/UNPAID -> CONFIRMED',
        order: createMockOrder({
          paymentMethod: PaymentMethod.VNPAY,
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.CONFIRMED },
      },
      {
        name: 'VNPAY CANCELLED/REFUND_PENDING -> CONFIRMED',
        order: createMockOrder({
          paymentMethod: PaymentMethod.VNPAY,
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.REFUND_PENDING,
        }),
        dto: { status: OrderStatus.CONFIRMED },
      },
    ])('nên ném 409 INVALID_ORDER_TRANSITION khi $name (BR-022)', async ({ order, dto }) => {
      const { service, dataSource } = createServiceHarness();
      const { manager, createQueryBuilder } = createAdminUpdateManager({ initialOrder: order });
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.updateStatusByAdmin(ORDER_ID, dto),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
      expect(createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([
      { name: 'undefined', cancelReason: undefined },
      { name: 'chỉ toàn khoảng trắng', cancelReason: '   ' },
    ])(
      'nên ném 400 VALIDATION_ERROR khi hủy đơn nhưng cancelReason là $name (phòng thủ service, BR-021)',
      async ({ cancelReason }) => {
        const { service, dataSource } = createServiceHarness();
        const { manager, createQueryBuilder } = createAdminUpdateManager({
          initialOrder: createMockOrder(),
        });
        dataSource.transaction = mockTransaction(manager);

        await expectAppError(
          () =>
            service.updateStatusByAdmin(ORDER_ID, {
              status: OrderStatus.CANCELLED,
              cancelReason,
            }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it.each([
      {
        rule: '#2 COD PENDING -> CONFIRMED',
        paymentMethod: PaymentMethod.COD,
        fromOrder: OrderStatus.PENDING,
        fromPayment: PaymentStatus.UNPAID,
        target: OrderStatus.CONFIRMED,
        nextPayment: PaymentStatus.UNPAID,
      },
      {
        rule: '#3 COD CONFIRMED -> SHIPPING',
        paymentMethod: PaymentMethod.COD,
        fromOrder: OrderStatus.CONFIRMED,
        fromPayment: PaymentStatus.UNPAID,
        target: OrderStatus.SHIPPING,
        nextPayment: PaymentStatus.UNPAID,
      },
      {
        rule: '#13 VNPAY PENDING/PAID -> CONFIRMED/PAID',
        paymentMethod: PaymentMethod.VNPAY,
        fromOrder: OrderStatus.PENDING,
        fromPayment: PaymentStatus.PAID,
        target: OrderStatus.CONFIRMED,
        nextPayment: PaymentStatus.PAID,
      },
      {
        rule: '#14 VNPAY CONFIRMED/PAID -> SHIPPING/PAID',
        paymentMethod: PaymentMethod.VNPAY,
        fromOrder: OrderStatus.CONFIRMED,
        fromPayment: PaymentStatus.PAID,
        target: OrderStatus.SHIPPING,
        nextPayment: PaymentStatus.PAID,
      },
    ])(
      'nên chuyển trạng thái $rule mà không đổi kho hoặc điểm (BR-022)',
      async ({ paymentMethod, fromOrder, fromPayment, target, nextPayment }) => {
        const { service, dataSource } = createServiceHarness();
        const initialOrder = createMockOrder({
          paymentMethod,
          orderStatus: fromOrder,
          paymentStatus: fromPayment,
        });
        const refetchedOrder = createMockOrder({
          paymentMethod,
          orderStatus: target,
          paymentStatus: nextPayment,
        });
        const { manager, orderUpdateQb, productRepo } = createAdminUpdateManager({
          initialOrder,
          refetchedOrder,
        });
        dataSource.transaction = mockTransaction(manager);

        const result = await service.updateStatusByAdmin(ORDER_ID, { status: target });

        expect(orderUpdateQb.set).toHaveBeenCalledWith({
          orderStatus: target,
          paymentStatus: nextPayment,
        });
        expect(orderUpdateQb.andWhere).not.toHaveBeenCalledWith('is_points_awarded = false');
        expect(orderUpdateQb.returning).toHaveBeenCalledWith('id, order_status, payment_status');
        expect(productRepo.createQueryBuilder).not.toHaveBeenCalled();
        expect(result.orderStatus).toBe(target);
        expect(result.paymentStatus).toBe(nextPayment);
      },
    );

    it.each([
      {
        rule: '#4 COD SHIPPING/UNPAID -> DELIVERED/PAID',
        paymentMethod: PaymentMethod.COD,
        fromPayment: PaymentStatus.UNPAID,
      },
      {
        rule: '#18 VNPAY SHIPPING/PAID -> DELIVERED/PAID',
        paymentMethod: PaymentMethod.VNPAY,
        fromPayment: PaymentStatus.PAID,
      },
    ])(
      'nên hoàn tất đơn $rule, đặt isPointsAwarded=true kèm WHERE is_points_awarded = false (BR-022, IT-03)',
      async ({ paymentMethod, fromPayment }) => {
        const { service, dataSource } = createServiceHarness();
        const initialOrder = createMockOrder({
          paymentMethod,
          orderStatus: OrderStatus.SHIPPING,
          paymentStatus: fromPayment,
          isPointsAwarded: false,
        });
        const refetchedOrder = createMockOrder({
          paymentMethod,
          orderStatus: OrderStatus.DELIVERED,
          paymentStatus: PaymentStatus.PAID,
          isPointsAwarded: true,
        });
        const { manager, orderUpdateQb, productRepo } = createAdminUpdateManager({
          initialOrder,
          refetchedOrder,
        });
        dataSource.transaction = mockTransaction(manager);

        const result = await service.updateStatusByAdmin(ORDER_ID, {
          status: OrderStatus.DELIVERED,
        });

        expect(orderUpdateQb.set).toHaveBeenCalledWith({
          orderStatus: OrderStatus.DELIVERED,
          paymentStatus: PaymentStatus.PAID,
          isPointsAwarded: true,
        });
        expect(orderUpdateQb.andWhere).toHaveBeenCalledWith('is_points_awarded = false');
        expect(orderUpdateQb.returning).toHaveBeenCalledWith('id, order_status, payment_status');
        expect(productRepo.createQueryBuilder).not.toHaveBeenCalled();
        expect(result.orderStatus).toBe(OrderStatus.DELIVERED);
        expect(result.paymentStatus).toBe(PaymentStatus.PAID);
      },
    );

    it.each([OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPING])(
      'nên hủy đơn COD từ %s: ghi cancelledBy=ADMIN, cancelReason đã trim và hoàn kho theo productId ASC (BR-017, BR-021, BR-022 #6)',
      async (fromStatus) => {
        const { service, dataSource } = createServiceHarness();
        const itemB = createMockOrderItem({
          id: ORDER_ITEM_ID_2,
          productId: PRODUCT_ID_B,
          quantity: 3,
        });
        const itemA = createMockOrderItem({
          id: ORDER_ITEM_ID_1,
          productId: PRODUCT_ID_A,
          quantity: 2,
        });
        const initialOrder = createMockOrder({
          paymentMethod: PaymentMethod.COD,
          orderStatus: fromStatus,
          paymentStatus: PaymentStatus.UNPAID,
          items: [itemB, itemA],
        });
        const refetchedOrder = createMockOrder({
          ...initialOrder,
          orderStatus: OrderStatus.CANCELLED,
          cancelledBy: CancelledBy.ADMIN,
          cancelReason: 'Khách không nghe máy',
        });
        const { manager, orderUpdateQb, productUpdateQbs } = createAdminUpdateManager({
          initialOrder,
          refetchedOrder,
        });
        dataSource.transaction = mockTransaction(manager);

        const result = await service.updateStatusByAdmin(ORDER_ID, {
          status: OrderStatus.CANCELLED,
          cancelReason: '  Khách không nghe máy  ',
        });

        expect(orderUpdateQb.set).toHaveBeenCalledWith({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.UNPAID,
          cancelledBy: CancelledBy.ADMIN,
          cancelReason: 'Khách không nghe máy',
        });
        expect(productUpdateQbs).toHaveLength(2);
        expect(productUpdateQbs[0].where).toHaveBeenCalledWith('id = :id', { id: PRODUCT_ID_A });
        expect(productUpdateQbs[0].setParameter).toHaveBeenCalledWith('qty', 2);
        expect(productUpdateQbs[1].where).toHaveBeenCalledWith('id = :id', { id: PRODUCT_ID_B });
        expect(productUpdateQbs[1].setParameter).toHaveBeenCalledWith('qty', 3);

        const setPayload = productUpdateQbs[0].set.mock.calls[0] as [{ stock: () => string }];
        expect(setPayload[0].stock()).toBe('"stock" + :qty');

        expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
        expect(result.cancelledBy).toBe(CancelledBy.ADMIN);
        expect(result.cancelReason).toBe('Khách không nghe máy');
      },
    );

    it.each([
      {
        rule: '#12 VNPAY PENDING/UNPAID -> CANCELLED/UNPAID',
        fromOrder: OrderStatus.PENDING,
        fromPayment: PaymentStatus.UNPAID,
        nextPayment: PaymentStatus.UNPAID,
      },
      {
        rule: '#15 VNPAY PENDING/PAID -> CANCELLED/REFUND_PENDING',
        fromOrder: OrderStatus.PENDING,
        fromPayment: PaymentStatus.PAID,
        nextPayment: PaymentStatus.REFUND_PENDING,
      },
      {
        rule: '#15 VNPAY CONFIRMED/PAID -> CANCELLED/REFUND_PENDING',
        fromOrder: OrderStatus.CONFIRMED,
        fromPayment: PaymentStatus.PAID,
        nextPayment: PaymentStatus.REFUND_PENDING,
      },
      {
        rule: '#15 VNPAY SHIPPING/PAID -> CANCELLED/REFUND_PENDING',
        fromOrder: OrderStatus.SHIPPING,
        fromPayment: PaymentStatus.PAID,
        nextPayment: PaymentStatus.REFUND_PENDING,
      },
    ])(
      'nên hủy đơn $rule và hoàn kho (BR-022)',
      async ({ fromOrder, fromPayment, nextPayment }) => {
        const { service, dataSource } = createServiceHarness();
        const initialOrder = createMockOrder({
          paymentMethod: PaymentMethod.VNPAY,
          orderStatus: fromOrder,
          paymentStatus: fromPayment,
        });
        const refetchedOrder = createMockOrder({
          ...initialOrder,
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: nextPayment,
          cancelledBy: CancelledBy.ADMIN,
          cancelReason: 'Hết hàng ngoài kho',
        });
        const { manager, orderUpdateQb, productUpdateQbs } = createAdminUpdateManager({
          initialOrder,
          refetchedOrder,
        });
        dataSource.transaction = mockTransaction(manager);

        const result = await service.updateStatusByAdmin(ORDER_ID, {
          status: OrderStatus.CANCELLED,
          cancelReason: 'Hết hàng ngoài kho',
        });

        expect(orderUpdateQb.set).toHaveBeenCalledWith({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: nextPayment,
          cancelledBy: CancelledBy.ADMIN,
          cancelReason: 'Hết hàng ngoài kho',
        });
        expect(productUpdateQbs).toHaveLength(1);
        expect(productUpdateQbs[0].where).toHaveBeenCalledWith('id = :id', { id: PRODUCT_ID_A });
        expect(result.paymentStatus).toBe(nextPayment);
      },
    );

    it.each([
      {
        name: 'DELIVERED cạnh tranh (IT-03)',
        initialOrder: createMockOrder({
          orderStatus: OrderStatus.SHIPPING,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.DELIVERED },
      },
      {
        name: 'CANCELLED cạnh tranh',
        initialOrder: createMockOrder({
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
        }),
        dto: { status: OrderStatus.CANCELLED, cancelReason: 'Hủy đồng thời' },
      },
    ])(
      'nên ném 409 INVALID_ORDER_TRANSITION và không hoàn kho khi $name có affected !== 1 (NFR-013, ADR-007)',
      async ({ initialOrder, dto }) => {
        const { service, dataSource } = createServiceHarness();
        const { manager, productRepo } = createAdminUpdateManager({
          initialOrder,
          updateOrderAffected: 0,
        });
        dataSource.transaction = mockTransaction(manager);

        await expectAppError(
          () => service.updateStatusByAdmin(ORDER_ID, dto),
          HttpStatus.CONFLICT,
          ERROR_CODES.INVALID_ORDER_TRANSITION,
        );
        expect(productRepo.createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('nên ném 404 NOT_FOUND nếu sản phẩm cần hoàn kho không tồn tại (restoreStockProduct affected !== 1)', async () => {
      const { service, dataSource } = createServiceHarness();
      const { manager } = createAdminUpdateManager({
        initialOrder: createMockOrder(),
        updateOrderAffected: 1,
        restoreProductAffected: 0,
      });
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () =>
          service.updateStatusByAdmin(ORDER_ID, {
            status: OrderStatus.CANCELLED,
            cancelReason: 'Không tìm thấy sản phẩm',
          }),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it('nên ném lỗi nếu truy vấn lại đơn sau khi update trả null', async () => {
      const { service, dataSource } = createServiceHarness();
      const { manager } = createAdminUpdateManager({
        initialOrder: createMockOrder(),
        updateOrderAffected: 1,
        refetchedOrder: null,
      });
      dataSource.transaction = mockTransaction(manager);

      await expect(
        service.updateStatusByAdmin(ORDER_ID, { status: OrderStatus.CONFIRMED }),
      ).rejects.toThrow('Can not find order after update');
    });

    it('nên cộng order.earnedPoints vào users.green_points đúng 1 lần khi chuyển SHIPPING -> DELIVERED (FR-019, BR-006, IT-03)', async () => {
      const { service, dataSource } = createServiceHarness();
      const initialOrder = createMockOrder({
        paymentMethod: PaymentMethod.COD,
        orderStatus: OrderStatus.SHIPPING,
        paymentStatus: PaymentStatus.UNPAID,
        earnedPoints: 23,
        isPointsAwarded: false,
      });
      const refetchedOrder = createMockOrder({
        ...initialOrder,
        orderStatus: OrderStatus.DELIVERED,
        paymentStatus: PaymentStatus.PAID,
        isPointsAwarded: true,
      });
      const { manager, userRepo, userUpdateQbs } = createAdminUpdateManager({
        initialOrder,
        refetchedOrder,
      });
      dataSource.transaction = mockTransaction(manager);

      const result = await service.updateStatusByAdmin(ORDER_ID, {
        status: OrderStatus.DELIVERED,
      });

      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(userUpdateQbs).toHaveLength(1);
      const setPayload = userUpdateQbs[0].set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" + :points');
      expect(userUpdateQbs[0].where).toHaveBeenCalledWith('id = :userId', { userId: USER_ID });
      expect(userUpdateQbs[0].setParameter).toHaveBeenCalledWith('points', 23);
      expect(result.orderStatus).toBe(OrderStatus.DELIVERED);

      // Khi affected === 0 (race condition), không cộng điểm trùng
      const { manager: raceManager, userRepo: raceUserRepo } = createAdminUpdateManager({
        initialOrder,
        updateOrderAffected: 0,
      });
      dataSource.transaction = mockTransaction(raceManager);

      await expectAppError(
        () => service.updateStatusByAdmin(ORDER_ID, { status: OrderStatus.DELIVERED }),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
      expect(raceUserRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('nên hoàn 100% order.usedPoints về users.green_points khi Admin hủy đơn (FR-019, BR-007)', async () => {
      const { service, dataSource } = createServiceHarness();
      const initialOrder = createMockOrder({
        paymentMethod: PaymentMethod.COD,
        orderStatus: OrderStatus.CONFIRMED,
        paymentStatus: PaymentStatus.UNPAID,
        usedPoints: 25,
        discountAmount: 25_000,
      });
      const refetchedOrder = createMockOrder({
        ...initialOrder,
        orderStatus: OrderStatus.CANCELLED,
        cancelledBy: CancelledBy.ADMIN,
        cancelReason: 'Hết hàng',
      });
      const { manager, userRepo, userUpdateQbs, productUpdateQbs } = createAdminUpdateManager({
        initialOrder,
        refetchedOrder,
      });
      dataSource.transaction = mockTransaction(manager);

      const result = await service.updateStatusByAdmin(ORDER_ID, {
        status: OrderStatus.CANCELLED,
        cancelReason: 'Hết hàng',
      });

      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(userUpdateQbs).toHaveLength(1);
      const setPayload = userUpdateQbs[0].set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" + :points');
      expect(userUpdateQbs[0].where).toHaveBeenCalledWith('id = :userId', { userId: USER_ID });
      expect(userUpdateQbs[0].setParameter).toHaveBeenCalledWith('points', 25);
      expect(userUpdateQbs[0].execute.mock.invocationCallOrder[0]).toBeLessThan(
        productUpdateQbs[0].execute.mock.invocationCallOrder[0],
      );
      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
    });
  });

  describe('AdminOrdersController', () => {
    it('nên khai báo @Roles(UserRole.ADMIN), @Controller("admin/orders"), không gắn ThrottlerGuard và gắn AppParseUUIDPipe cho :id', () => {
      expect(Reflect.getMetadata(PATH_METADATA, AdminOrdersController)).toBe('admin/orders');
      expect(Reflect.getMetadata(ROLES_KEY, AdminOrdersController)).toEqual([UserRole.ADMIN]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminOrdersController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, AdminOrdersController)).toBeUndefined();

      for (const methodName of ['findAll', 'findOne', 'updateStatus'] as const) {
        const descriptor = Object.getOwnPropertyDescriptor(
          AdminOrdersController.prototype,
          methodName,
        );
        const handler = descriptor?.value as object;
        expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      }

      for (const methodName of ['findOne', 'updateStatus'] as const) {
        const argsMeta = Reflect.getMetadata(
          ROUTE_ARGS_METADATA,
          AdminOrdersController,
          methodName,
        ) as Record<string, { data?: string; pipes?: unknown[] }>;
        const idArg = Object.values(argsMeta).find((arg) => arg.data === 'id');
        expect(idArg?.pipes).toContain(AppParseUUIDPipe);
      }
    });

    it('nên delegate findAll, findOne, updateStatus xuống OrdersService đúng tham số', async () => {
      const mockService = {
        findAllAdmin: jest.fn().mockResolvedValue({ data: [], meta: {} }),
        findOneAdmin: jest.fn().mockResolvedValue({ id: ORDER_ID }),
        updateStatusByAdmin: jest.fn().mockResolvedValue({ id: ORDER_ID }),
      };
      const controller = new AdminOrdersController(mockService as unknown as OrdersService);
      const queryDto = plainToInstance(AdminOrdersQueryDto, {
        orderStatus: OrderStatus.PENDING,
      });
      const updateDto = plainToInstance(UpdateOrderStatusDto, {
        status: OrderStatus.CONFIRMED,
      });

      await controller.findAll(queryDto);
      await controller.findOne(ORDER_ID);
      await controller.updateStatus(ORDER_ID, updateDto);

      expect(mockService.findAllAdmin).toHaveBeenCalledWith(queryDto);
      expect(mockService.findOneAdmin).toHaveBeenCalledWith(ORDER_ID);
      expect(mockService.updateStatusByAdmin).toHaveBeenCalledWith(ORDER_ID, updateDto);
    });
  });
});

describe('OrdersService.findOneByCustomer - isReviewed (T-203)', () => {
  it('nên trả isReviewed: false cho mọi phần tử items khi đơn hàng chưa có đánh giá nào (FR-017)', async () => {
    const { service, orderRepository, reviewRepository } = createServiceHarness();
    const order = createMockOrder({
      orderStatus: OrderStatus.DELIVERED,
      items: [
        createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID_A }),
        createMockOrderItem({ id: ORDER_ITEM_ID_2, productId: PRODUCT_ID_B }),
      ],
    });
    orderRepository.findOne.mockResolvedValue(order);
    reviewRepository.find.mockResolvedValue([]);

    const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

    expect(reviewRepository.find).toHaveBeenCalledTimes(1);
    expect(reviewRepository.find).toHaveBeenCalledWith({
      select: {
        orderItemId: true,
      },
      where: { orderItemId: In([ORDER_ITEM_ID_1, ORDER_ITEM_ID_2]) },
    });
    expect(result.items.map((item) => ({ id: item.id, isReviewed: item.isReviewed }))).toEqual([
      { id: ORDER_ITEM_ID_1, isReviewed: false },
      { id: ORDER_ITEM_ID_2, isReviewed: false },
    ]);
  });

  it('nên trả đúng isReviewed: true cho item đã đánh giá và false cho item chưa đánh giá trong cùng đơn nhiều sản phẩm (FR-017)', async () => {
    const { service, orderRepository, reviewRepository } = createServiceHarness();
    const order = createMockOrder({
      orderStatus: OrderStatus.DELIVERED,
      items: [
        createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID_A }),
        createMockOrderItem({ id: ORDER_ITEM_ID_2, productId: PRODUCT_ID_B }),
      ],
    });
    orderRepository.findOne.mockResolvedValue(order);
    reviewRepository.find.mockResolvedValue([
      { orderItemId: ORDER_ITEM_ID_1, status: ReviewStatus.VISIBLE },
    ]);

    const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

    expect(result.items.map((item) => ({ id: item.id, isReviewed: item.isReviewed }))).toEqual([
      { id: ORDER_ITEM_ID_1, isReviewed: true },
      { id: ORDER_ITEM_ID_2, isReviewed: false },
    ]);
  });

  it('nên trả isReviewed: true ngay cả khi review của orderItem đang ở trạng thái HIDDEN vì UNIQUE(order_item_id) (BR-012, FR-017)', async () => {
    const { service, orderRepository, reviewRepository } = createServiceHarness();
    const order = createMockOrder({
      orderStatus: OrderStatus.DELIVERED,
      items: [createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID_A })],
    });
    orderRepository.findOne.mockResolvedValue(order);
    reviewRepository.find.mockImplementation((opts: { where?: Record<string, unknown> }) => {
      if (opts?.where && 'status' in opts.where) {
        return Promise.resolve([]);
      }
      return Promise.resolve([{ orderItemId: ORDER_ITEM_ID_1, status: ReviewStatus.HIDDEN }]);
    });

    const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

    expect(result.items).toHaveLength(1);
    expect(result.items[0].isReviewed).toBe(true);
  });

  it('nên không truy vấn bảng reviews khi order.items rỗng và trả về items: [] (FR-017)', async () => {
    const { service, orderRepository, reviewRepository } = createServiceHarness();
    orderRepository.findOne.mockResolvedValue(
      createMockOrder({ orderStatus: OrderStatus.DELIVERED, items: [] }),
    );

    const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

    expect(result.items).toEqual([]);
    expect(reviewRepository.find).not.toHaveBeenCalled();
  });

  it.each([
    OrderStatus.PENDING,
    OrderStatus.CONFIRMED,
    OrderStatus.SHIPPING,
    OrderStatus.CANCELLED,
  ])(
    'nên không truy vấn bảng reviews khi đơn ở trạng thái %s (chưa DELIVERED) và vẫn trả isReviewed: false (BR-012, FR-017)',
    async (orderStatus) => {
      const { service, orderRepository, reviewRepository } = createServiceHarness();
      orderRepository.findOne.mockResolvedValue(
        createMockOrder({
          orderStatus,
          items: [createMockOrderItem({ id: ORDER_ITEM_ID_1, productId: PRODUCT_ID_A })],
        }),
      );

      const result = await service.findOneByCustomer(USER_ID, ORDER_ID);

      expect(reviewRepository.find).not.toHaveBeenCalled();
      expect(result.items).toHaveLength(1);
      expect(result.items[0].isReviewed).toBe(false);
    },
  );

  it('nên không gắn cờ isReviewed trên phản hồi của createCustomerOrder, cancelByCustomer, findOneAdmin, updateStatusByAdmin (FR-016, FR-018, FR-019)', () => {
    const { service } = createServiceHarness();
    const order = createMockOrder();

    const detailDto = service.toOrderDetailDto(order);

    expect(detailDto.items).toHaveLength(1);
    expect('isReviewed' in detailDto.items[0]).toBe(false);
    expect(detailDto.items[0].isReviewed).toBeUndefined();
  });
});

function setupVnpayConfigMock(configService: ConfigService) {
  const envMap: Record<string, string> = {
    VNP_TMN_CODE: 'PLANTSHOP01',
    VNP_HASH_SECRET: 'TEST_VNPAY_HASH_SECRET_ABC',
    VNP_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    VNP_RETURN_URL: 'https://plantshop.local/api/v1/payments/vnpay-return',
  };
  (configService.getOrThrow as jest.Mock).mockImplementation((key: string) => envMap[key]);
  return envMap;
}

describe('OrdersModule VNPay & confirm-refund (T-206)', () => {
  describe('OrdersService.createCustomerOrder (VNPAY)', () => {
    it.each([VNPAY_MAX_PENDING_ORDERS, VNPAY_MAX_PENDING_ORDERS + 1])(
      'nên ném 409 TOO_MANY_PENDING_PAYMENTS khi user đã có %i đơn VNPAY PENDING/UNPAID sau FOR UPDATE (FR-016, BR-019, ADR-007)',
      async (pendingCount) => {
        const { service, dataSource } = createServiceHarness();
        const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
        const orderRepo = {
          count: jest.fn().mockResolvedValue(pendingCount),
          save: jest.fn(),
        };
        const query = jest.fn();

        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === User) return userRepo;
            if (entity === Order) return orderRepo;
            return {};
          }),
          query,
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
        );

        await expectAppError(
          () => service.createCustomerOrder(USER_ID, dto),
          HttpStatus.CONFLICT,
          ERROR_CODES.TOO_MANY_PENDING_PAYMENTS,
        );

        expect(userRepo.findOne).toHaveBeenCalledWith({
          where: { id: USER_ID },
          lock: { mode: 'pessimistic_write' },
        });
        expect(orderRepo.count).toHaveBeenCalledWith({
          where: {
            userId: USER_ID,
            paymentMethod: PaymentMethod.VNPAY,
            orderStatus: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.UNPAID,
          },
        });
        expect(query).not.toHaveBeenCalled();
        expect(orderRepo.save).not.toHaveBeenCalled();
      },
    );

    it.each([0, 1])(
      'nên cho phép tạo đơn VNPAY khi user có %i đơn VNPAY PENDING/UNPAID (FR-016, BR-019)',
      async (pendingCount) => {
        const { service, dataSource, configService } = createServiceHarness();
        setupVnpayConfigMock(configService);

        const savedOrder = createMockOrder({
          paymentMethod: PaymentMethod.VNPAY,
          orderStatus: OrderStatus.PENDING,
          paymentStatus: PaymentStatus.UNPAID,
        });
        const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
        const orderRepo = {
          count: jest.fn().mockResolvedValue(pendingCount),
          save: jest.fn().mockResolvedValue(savedOrder),
          update: jest.fn().mockResolvedValue({ affected: 1 }),
        };
        const orderItemRepo = { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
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
          createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
        );

        const result = await service.createCustomerOrder(USER_ID, dto);

        expect(result.id).toBe(ORDER_ID);
        expect(result.paymentMethod).toBe(PaymentMethod.VNPAY);
        expect(result.paymentUrl).toBeDefined();
      },
    );

    it('nên sinh vnpTxnRef là UUID bỏ dấu gạch nối (32 hex) và paymentExpiresAt = createdAt + 15 phút (BR-018)', async () => {
      const { service, dataSource, configService } = createServiceHarness();
      setupVnpayConfigMock(configService);

      const createdAt = new Date('2026-12-14T02:00:00.000Z');
      const expectedExpiresAt = new Date(createdAt.getTime() + VNPAY_EXPIRE_MINUTES * 60 * 1000);
      const expectedTxnRef = ORDER_ID.replace(/-/g, '');

      const savedOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        createdAt,
      });
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(savedOrder),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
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
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto);

      expect(expectedTxnRef).toMatch(/^[0-9a-f]{32}$/);
      expect(orderRepo.update).toHaveBeenCalledWith(ORDER_ID, {
        vnpTxnRef: expectedTxnRef,
        paymentExpiresAt: expectedExpiresAt,
      });
      expect(result.paymentExpiresAt).toEqual(expectedExpiresAt);

      const parsedUrl = new URL(result.paymentUrl ?? '');
      expect(parsedUrl.searchParams.get('vnp_TxnRef')).toBe(expectedTxnRef);
    });

    it('nên tạo paymentUrl ký HMAC-SHA512 đúng chuẩn VNPay (vnp_CreateDate, vnp_ExpireDate theo GMT+7, vnp_Amount = totalAmount * 100) và chỉ trả 1 lần (FR-016, BR-018, ADR-005)', async () => {
      const { service, orderRepository, dataSource, configService } = createServiceHarness();
      const envMap = setupVnpayConfigMock(configService);

      // 2026-12-14T02:00:00.000Z = 2026-12-14 09:00:00 GMT+7
      const createdAt = new Date('2026-12-14T02:00:00.000Z');
      const savedOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        subtotal: 200_000,
        shippingFee: 50_000,
        totalAmount: 250_000,
        createdAt,
      });
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(savedOrder),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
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
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
      );

      const createRes = await service.createCustomerOrder(USER_ID, dto, '192.168.1.10');
      expect(createRes.paymentUrl).toBeDefined();

      const parsedUrl = new URL(createRes.paymentUrl ?? '');
      expect(`${parsedUrl.origin}${parsedUrl.pathname}`).toBe(envMap.VNP_URL);

      const params = parsedUrl.searchParams;
      expect(params.get('vnp_Version')).toBe('2.1.0');
      expect(params.get('vnp_Command')).toBe('pay');
      expect(params.get('vnp_TmnCode')).toBe(envMap.VNP_TMN_CODE);
      expect(params.get('vnp_Amount')).toBe('25000000');
      expect(params.get('vnp_CurrCode')).toBe('VND');
      expect(params.get('vnp_TxnRef')).toBe(ORDER_ID.replace(/-/g, ''));
      expect(params.get('vnp_OrderInfo')).toBe(`Thanh toan don hang ${ORDER_ID}`);
      expect(params.get('vnp_OrderType')).toBe('other');
      expect(params.get('vnp_Locale')).toBe('vn');
      expect(params.get('vnp_ReturnUrl')).toBe(envMap.VNP_RETURN_URL);
      expect(params.get('vnp_IpAddr')).toBe('192.168.1.10');
      expect(params.get('vnp_CreateDate')).toBe('20261214090000');
      expect(params.get('vnp_ExpireDate')).toBe('20261214091500');

      const receivedHash = params.get('vnp_SecureHash');
      const signedParams = new URLSearchParams();
      for (const key of Array.from(params.keys())
        .filter((k) => k !== 'vnp_SecureHash')
        .sort()) {
        const val = params.get(key);
        if (val !== null) signedParams.append(key, val);
      }
      expect(receivedHash).toBe(hmacSha512Hex(envMap.VNP_HASH_SECRET, signedParams.toString()));

      // Kiểm tra GET /orders/:id & GET /orders không bao giờ trả lại paymentUrl (BR-018)
      orderRepository.findOne.mockResolvedValue(savedOrder);
      const detailRes = await service.findOneByCustomer(USER_ID, ORDER_ID);
      expect('paymentUrl' in detailRes).toBe(false);

      orderRepository.createQueryBuilder.mockReturnValue(createOrderListQb([savedOrder], 1));
      const listRes = await service.findAllByCustomer(USER_ID, { page: 1, limit: 10 });
      expect('paymentUrl' in listRes.data[0]).toBe(false);
    });

    it.each([
      ['::1', '127.0.0.1'],
      ['::ffff:203.0.113.5', '203.0.113.5'],
    ])(
      'nên chuẩn hóa clientIp %s thành IPv4 %s cho tham số vnp_IpAddr',
      async (rawIp, expectedIpv4) => {
        const { service, dataSource, configService } = createServiceHarness();
        setupVnpayConfigMock(configService);
        const savedOrder = createMockOrder({
          paymentMethod: PaymentMethod.VNPAY,
          vnpTxnRef: ORDER_ID.replace(/-/g, ''),
          createdAt: new Date('2026-12-14T02:00:00.000Z'),
          paymentExpiresAt: new Date('2026-12-14T02:15:00.000Z'),
        });

        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === User) return { findOne: jest.fn().mockResolvedValue(createMockUser()) };
            if (entity === Order) {
              return {
                count: jest.fn().mockResolvedValue(0),
                save: jest.fn().mockResolvedValue(savedOrder),
                update: jest.fn().mockResolvedValue({ affected: 1 }),
              };
            }
            if (entity === OrderItem) {
              return { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
            }
            return {};
          }),
          query: jest.fn().mockResolvedValue([
            [
              {
                id: PRODUCT_ID_A,
                name: 'Cây Trầu Bà',
                price: 100_000,
                product_type: ProductType.PLANT,
                size: ProductSize.MEDIUM,
              },
            ],
            1,
          ]),
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
        );

        const createRes = await service.createCustomerOrder(USER_ID, dto, rawIp);
        const parsedUrl = new URL(createRes.paymentUrl ?? '');
        expect(parsedUrl.searchParams.get('vnp_IpAddr')).toBe(expectedIpv4);
      },
    );

    it('nên giữ paymentExpiresAt = null và không trả paymentUrl khi tạo đơn COD (BR-018)', async () => {
      const { service, dataSource, configService } = createServiceHarness();
      const savedOrder = createMockOrder({
        paymentMethod: PaymentMethod.COD,
        paymentExpiresAt: null,
        vnpTxnRef: null,
      });
      const userRepo = { findOne: jest.fn().mockResolvedValue(createMockUser()) };
      const orderRepo = {
        count: jest.fn(),
        save: jest.fn().mockResolvedValue(savedOrder),
        update: jest.fn(),
      };
      const orderItemRepo = { save: jest.fn().mockResolvedValue([createMockOrderItem()]) };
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
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.COD }),
      );

      const getOrThrowSpy = jest.spyOn(configService, 'getOrThrow');
      const result = await service.createCustomerOrder(USER_ID, dto);

      expect(result.paymentExpiresAt).toBeNull();
      expect('paymentUrl' in result).toBe(false);
      expect(orderRepo.count).not.toHaveBeenCalled();
      expect(orderRepo.update).not.toHaveBeenCalled();
      expect(getOrThrowSpy).not.toHaveBeenCalled();
    });
  });

  describe('OrdersService.confirmRefundByAdmin', () => {
    it('nên chuyển đơn VNPAY từ CANCELLED/REFUND_PENDING sang CANCELLED/REFUNDED với atomic UPDATE affected === 1 (FR-020, BR-022 #17)', async () => {
      const { service, dataSource } = createServiceHarness();
      const existingOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUND_PENDING,
        cancelledBy: CancelledBy.ADMIN,
        cancelReason: 'Hết hàng ngoài kho',
      });
      const refundedOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
        cancelledBy: CancelledBy.ADMIN,
        cancelReason: 'Hết hàng ngoài kho',
      });

      const orderRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(existingOrder)
          .mockResolvedValueOnce(refundedOrder),
      };
      const updateQb = createUpdateQb(1);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          return {};
        }),
        createQueryBuilder: jest.fn().mockReturnValue(updateQb),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const result = await service.confirmRefundByAdmin(ORDER_ID);

      expect(updateQb.set).toHaveBeenCalledWith({
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      });
      expect(updateQb.where).toHaveBeenCalledWith('"id" = :orderId', { orderId: ORDER_ID });
      expect(updateQb.andWhere).toHaveBeenCalledWith('order_status = :guardOrderStatus', {
        guardOrderStatus: OrderStatus.CANCELLED,
      });
      expect(updateQb.andWhere).toHaveBeenCalledWith('payment_status = :guardPaymentStatus', {
        guardPaymentStatus: PaymentStatus.REFUND_PENDING,
      });
      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(result.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });

    it('nên ném 404 NOT_FOUND khi không tìm thấy đơn hàng (FR-020)', async () => {
      const { service, dataSource } = createServiceHarness();
      const orderRepo = { findOne: jest.fn().mockResolvedValue(null) };
      const manager = {
        getRepository: jest.fn().mockReturnValue(orderRepo),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.confirmRefundByAdmin(ORDER_ID),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it.each([
      {
        label: 'đơn COD CANCELLED/UNPAID',
        paymentMethod: PaymentMethod.COD,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.UNPAID,
      },
      {
        label: 'đơn VNPAY CANCELLED/UNPAID',
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.UNPAID,
      },
      {
        label: 'đơn VNPAY đã CANCELLED/REFUNDED',
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
      },
      {
        label: 'đơn VNPAY CANCELLED/EXPIRED',
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.EXPIRED,
      },
      {
        label: 'đơn VNPAY PENDING/PAID',
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
      },
    ])(
      'nên ném 409 INVALID_ORDER_TRANSITION khi là $label (FR-020, BR-022)',
      async ({ paymentMethod, orderStatus, paymentStatus }) => {
        const { service, dataSource } = createServiceHarness();
        const orderRepo = {
          findOne: jest
            .fn()
            .mockResolvedValue(createMockOrder({ paymentMethod, orderStatus, paymentStatus })),
        };
        const createQueryBuilder = jest.fn();
        const manager = {
          getRepository: jest.fn().mockReturnValue(orderRepo),
          createQueryBuilder,
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        await expectAppError(
          () => service.confirmRefundByAdmin(ORDER_ID),
          HttpStatus.CONFLICT,
          ERROR_CODES.INVALID_ORDER_TRANSITION,
        );
        expect(createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('nên ném 409 INVALID_ORDER_TRANSITION khi atomic UPDATE trả về affected !== 1 (race condition) (BR-022, ADR-007)', async () => {
      const { service, dataSource } = createServiceHarness();
      const existingOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUND_PENDING,
      });
      const orderRepo = {
        findOne: jest.fn().mockResolvedValueOnce(existingOrder),
      };
      const updateQb = createUpdateQb(0);

      const manager = {
        getRepository: jest.fn().mockReturnValue(orderRepo),
        createQueryBuilder: jest.fn().mockReturnValue(updateQb),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await expectAppError(
        () => service.confirmRefundByAdmin(ORDER_ID),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
      expect(orderRepo.findOne).toHaveBeenCalledTimes(1);
    });

    it('nên không hoàn kho hoặc thay đổi điểm khi confirm-refund (FR-020, BR-022 #17)', async () => {
      const { service, dataSource } = createServiceHarness();
      const existingOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUND_PENDING,
        usedPoints: 20,
        earnedPoints: 15,
      });
      const refundedOrder = createMockOrder({
        paymentMethod: PaymentMethod.VNPAY,
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.REFUNDED,
        usedPoints: 20,
        earnedPoints: 15,
      });

      const orderRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(existingOrder)
          .mockResolvedValueOnce(refundedOrder),
      };
      const updateQb = createUpdateQb(1);
      const query = jest.fn();
      const getRepository = jest.fn((entity: unknown) => {
        if (entity === Order) return orderRepo;
        throw new Error(`Unexpected repository access: ${String(entity)}`);
      });

      const manager = {
        getRepository,
        createQueryBuilder: jest.fn().mockReturnValue(updateQb),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      await service.confirmRefundByAdmin(ORDER_ID);

      expect(query).not.toHaveBeenCalled();
      expect(getRepository).toHaveBeenCalledTimes(1);
      expect(getRepository).toHaveBeenCalledWith(Order);
    });
  });

  describe('AdminOrdersController.confirmRefund & OrdersController.create IP', () => {
    it('nên gắn route PATCH :id/confirm-refund với AppParseUUIDPipe và ủy quyền tới ordersService.confirmRefundByAdmin (FR-020)', async () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        AdminOrdersController.prototype,
        'confirmRefund',
      );
      const handler = descriptor?.value as object;

      expect(Reflect.getMetadata(ROLES_KEY, AdminOrdersController)).toEqual([UserRole.ADMIN]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(':id/confirm-refund');
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.PATCH);

      const argsMeta = Reflect.getMetadata(
        ROUTE_ARGS_METADATA,
        AdminOrdersController,
        'confirmRefund',
      ) as Record<string, { data?: string; pipes?: unknown[] }>;
      const idArg = Object.values(argsMeta).find((arg) => arg.data === 'id');
      expect(idArg?.pipes).toContain(AppParseUUIDPipe);

      const mockService = {
        confirmRefundByAdmin: jest.fn().mockResolvedValue({
          id: ORDER_ID,
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.REFUNDED,
        }),
      };
      const controller = new AdminOrdersController(mockService as unknown as OrdersService);
      const res = await controller.confirmRefund(ORDER_ID);

      expect(mockService.confirmRefundByAdmin).toHaveBeenCalledWith(ORDER_ID);
      expect(res.paymentStatus).toBe(PaymentStatus.REFUNDED);
    });

    it('nên truyền clientIp xuống ordersService.createCustomerOrder khi OrdersController.create nhận IP', async () => {
      const mockService = {
        createCustomerOrder: jest.fn().mockResolvedValue({ id: ORDER_ID }),
      };
      const controller = new OrdersController(mockService as unknown as OrdersService);
      const user: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };
      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({ paymentMethod: PaymentMethod.VNPAY }),
      );

      await controller.create(user, dto, '203.0.113.42');

      expect(mockService.createCustomerOrder).toHaveBeenCalledWith(USER_ID, dto, '203.0.113.42');
    });
  });

  describe('T-406: CreateOrderDto & OrdersService.createCustomerOrder với shoppingPlanId (FR-032, BR-032, BR-036, ADR-018)', () => {
    function createMockShoppingPlan(overrides: Partial<ShoppingPlan> = {}): ShoppingPlan {
      return {
        id: SHOPPING_PLAN_ID,
        userId: USER_ID,
        user: createMockUser(),
        title: 'Kế hoạch ban công xanh',
        spaceProfile: null,
        budgetVnd: 1_000_000,
        status: ShoppingPlanStatus.DRAFT,
        convertedOrderId: null,
        convertedOrder: null,
        notes: null,
        items: [],
        createdAt: NOW,
        updatedAt: NOW,
        ...overrides,
      };
    }

    function createPlanUpdateQb(affected: number) {
      return {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected }),
      };
    }

    describe('CreateOrderDto.shoppingPlanId validation', () => {
      const validationPipe = createGlobalValidationPipe();

      it('nên chấp nhận payload khi shoppingPlanId là UUIDv4 hợp lệ', async () => {
        const result = (await validationPipe.transform(
          createValidCreateOrderPayload({ shoppingPlanId: SHOPPING_PLAN_ID }),
          { type: 'body', metatype: CreateOrderDto },
        )) as CreateOrderDto;

        expect(result.shoppingPlanId).toBe(SHOPPING_PLAN_ID);
      });

      it('nên chấp nhận payload khi bỏ trống (omit) shoppingPlanId', async () => {
        const result = (await validationPipe.transform(createValidCreateOrderPayload(), {
          type: 'body',
          metatype: CreateOrderDto,
        })) as CreateOrderDto;

        expect(result.shoppingPlanId).toBeUndefined();
      });

      it.each([
        ['chuỗi không phải UUID', 'not-a-uuid'],
        ['chuỗi rỗng', ''],
        ['UUID không phải phiên bản v4', '70000000-0000-1000-8000-000000000001'],
        ['giá trị null', null],
      ])('nên từ chối shoppingPlanId với %s bằng 400 VALIDATION_ERROR', async (_label, invalid) => {
        await expectAppError(
          () =>
            validationPipe.transform(createValidCreateOrderPayload({ shoppingPlanId: invalid }), {
              type: 'body',
              metatype: CreateOrderDto,
            }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      });
    });

    it('nên giữ thứ tự khóa users -> shopping_plans -> products (ASC), giữ nguyên items giỏ hàng tự do và chuyển DRAFT -> CONVERTED trong cùng transaction (FR-032, BR-032, ADR-018)', async () => {
      const { service, dataSource } = createServiceHarness();
      const executionOrder: string[] = [];

      const userRepo = {
        findOne: jest.fn().mockImplementation(() => {
          executionOrder.push('lock:user');
          return Promise.resolve(createMockUser({ greenPoints: 0 }));
        }),
      };

      const planUpdateQb = createPlanUpdateQb(1);
      planUpdateQb.execute.mockImplementation(() => {
        executionOrder.push('update:shopping_plan');
        return Promise.resolve({ affected: 1 });
      });

      const shoppingPlanRepo = {
        findOne: jest.fn().mockImplementation(() => {
          executionOrder.push('lock:shopping_plan');
          // Plan gốc có items khác hoặc rỗng, nhưng Web JWT được sửa giỏ hàng tự do
          return Promise.resolve(
            createMockShoppingPlan({
              status: ShoppingPlanStatus.DRAFT,
              items: [],
            }),
          );
        }),
        createQueryBuilder: jest.fn().mockReturnValue(planUpdateQb),
      };

      const savedOrder = createMockOrder({
        subtotal: 550_000,
        shippingFee: 0,
        usedPoints: 0,
        discountAmount: 0,
        earnedPoints: 27,
        totalAmount: 550_000,
      });
      const orderRepo = {
        save: jest.fn().mockImplementation(() => {
          executionOrder.push('save:order');
          return Promise.resolve(savedOrder);
        }),
      };
      const orderItemRepo = {
        save: jest.fn().mockImplementation((items: Partial<OrderItem>[]) => {
          executionOrder.push('save:order_items');
          return Promise.resolve(
            items.map((item, idx) =>
              createMockOrderItem({
                ...item,
                id: idx === 0 ? ORDER_ITEM_ID_1 : ORDER_ITEM_ID_2,
              }),
            ),
          );
        }),
      };

      const query = jest
        .fn()
        .mockImplementationOnce((_sql: string, params: [number, string]) => {
          executionOrder.push(`update:product:${params[1]}`);
          return Promise.resolve([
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
        })
        .mockImplementationOnce((_sql: string, params: [number, string]) => {
          executionOrder.push(`update:product:${params[1]}`);
          return Promise.resolve([
            [
              {
                id: PRODUCT_ID_B,
                name: 'Chậu gốm lớn',
                price: 350_000,
                product_type: ProductType.POT,
                size: ProductSize.LARGE,
              },
            ],
            1,
          ]);
        });

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          throw new Error(`Unexpected repository access: ${String(entity)}`);
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      // Truyền items theo thứ tự ngược [B, A] để kiểm tra sort ASC và tự do giỏ hàng
      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          items: [
            { productId: PRODUCT_ID_B, quantity: 1 },
            { productId: PRODUCT_ID_A, quantity: 1 },
          ],
          shoppingPlanId: SHOPPING_PLAN_ID,
        }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto);

      expect(executionOrder).toEqual([
        'lock:user',
        'lock:shopping_plan',
        `update:product:${PRODUCT_ID_A}`,
        `update:product:${PRODUCT_ID_B}`,
        'save:order',
        'save:order_items',
        'update:shopping_plan',
      ]);
      expect(shoppingPlanRepo.findOne).toHaveBeenCalledWith({
        where: { id: SHOPPING_PLAN_ID, userId: USER_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(planUpdateQb.set).toHaveBeenCalledWith({
        status: ShoppingPlanStatus.CONVERTED,
        convertedOrderId: ORDER_ID,
      });
      expect(planUpdateQb.where).toHaveBeenCalledWith('id = :planId', {
        planId: SHOPPING_PLAN_ID,
      });
      expect(planUpdateQb.andWhere).toHaveBeenNthCalledWith(1, 'user_id = :userId', {
        userId: USER_ID,
      });
      expect(planUpdateQb.andWhere).toHaveBeenNthCalledWith(2, 'status = :draftStatus', {
        draftStatus: ShoppingPlanStatus.DRAFT,
      });
      expect(result.id).toBe(ORDER_ID);
      expect(result.items).toHaveLength(2);
    });

    it('nên chuyển DRAFT -> CONVERTED nguyên tử và vẫn trả paymentUrl khi đặt đơn VNPAY kèm shoppingPlanId', async () => {
      const { service, dataSource, configService } = createServiceHarness();
      (configService.getOrThrow as jest.Mock).mockImplementation((key: string) => {
        const map: Record<string, string> = {
          VNP_TMN_CODE: 'TESTTMN',
          VNP_HASH_SECRET: 'TESTSECRET',
          VNP_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
          VNP_RETURN_URL: 'http://localhost:5173/payment/vnpay-return',
        };
        return map[key];
      });

      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 0 })),
      };
      const planUpdateQb = createPlanUpdateQb(1);
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockShoppingPlan()),
        createQueryBuilder: jest.fn().mockReturnValue(planUpdateQb),
      };
      const savedOrder = createMockOrder({ paymentMethod: PaymentMethod.VNPAY });
      const orderRepo = {
        count: jest.fn().mockResolvedValue(0),
        save: jest.fn().mockResolvedValue(savedOrder),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const orderItemRepo = {
        save: jest.fn().mockResolvedValue([createMockOrderItem()]),
      };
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
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          throw new Error(`Unexpected repository access: ${String(entity)}`);
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          paymentMethod: PaymentMethod.VNPAY,
          shoppingPlanId: SHOPPING_PLAN_ID,
        }),
      );

      const result = await service.createCustomerOrder(USER_ID, dto, '127.0.0.1');

      expect(planUpdateQb.set).toHaveBeenCalledWith({
        status: ShoppingPlanStatus.CONVERTED,
        convertedOrderId: ORDER_ID,
      });
      expect(result.paymentUrl).toContain('https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?');
    });

    it('nên ném 404 NOT_FOUND khi shoppingPlanId không tồn tại hoặc thuộc user khác và không trừ kho/tạo đơn (BR-036)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser()),
      };
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(null),
        createQueryBuilder: jest.fn(),
      };
      const orderRepo = {
        save: jest.fn(),
      };
      const query = jest.fn();

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({ shoppingPlanId: SHOPPING_PLAN_ID }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
      expect(shoppingPlanRepo.findOne).toHaveBeenCalledWith({
        where: { id: SHOPPING_PLAN_ID, userId: USER_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(query).not.toHaveBeenCalled();
      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(shoppingPlanRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it.each([ShoppingPlanStatus.CONVERTED, ShoppingPlanStatus.ARCHIVED])(
      'nên ném 409 SHOPPING_PLAN_NOT_DRAFT khi shoppingPlan đang ở trạng thái %s và không trừ kho/tạo đơn (BR-032)',
      async (nonDraftStatus) => {
        const { service, dataSource } = createServiceHarness();
        const userRepo = {
          findOne: jest.fn().mockResolvedValue(createMockUser()),
        };
        const shoppingPlanRepo = {
          findOne: jest.fn().mockResolvedValue(createMockShoppingPlan({ status: nonDraftStatus })),
          createQueryBuilder: jest.fn(),
        };
        const orderRepo = {
          save: jest.fn(),
        };
        const query = jest.fn();

        const manager = {
          getRepository: jest.fn((entity: unknown) => {
            if (entity === User) return userRepo;
            if (entity === ShoppingPlan) return shoppingPlanRepo;
            if (entity === Order) return orderRepo;
            return {};
          }),
          query,
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const dto = plainToInstance(
          CreateOrderDto,
          createValidCreateOrderPayload({ shoppingPlanId: SHOPPING_PLAN_ID }),
        );

        await expectAppError(
          () => service.createCustomerOrder(USER_ID, dto),
          HttpStatus.CONFLICT,
          ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
        );
        expect(query).not.toHaveBeenCalled();
        expect(orderRepo.save).not.toHaveBeenCalled();
        expect(shoppingPlanRepo.createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('nên ném 409 SHOPPING_PLAN_NOT_DRAFT (rollback transaction) khi atomic UPDATE shopping_plans trả affected !== 1 (BR-032)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 0 })),
      };
      const planUpdateQb = createPlanUpdateQb(0);
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockShoppingPlan()),
        createQueryBuilder: jest.fn().mockReturnValue(planUpdateQb),
      };
      const orderRepo = {
        save: jest.fn().mockResolvedValue(createMockOrder()),
      };
      const orderItemRepo = {
        save: jest.fn().mockResolvedValue([createMockOrderItem()]),
      };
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
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({ shoppingPlanId: SHOPPING_PLAN_ID }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.CONFLICT,
        ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
      );
      expect(planUpdateQb.execute).toHaveBeenCalledTimes(1);
    });

    it('nên rollback transaction và không cập nhật shopping_plans khi trừ tồn kho thất bại (409 INSUFFICIENT_STOCK)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser()),
      };
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockShoppingPlan()),
        createQueryBuilder: jest.fn(),
      };
      const productQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: PRODUCT_ID_A,
          isActive: true,
          category: { id: CATEGORY_ID, isActive: true } as Category,
        }),
      };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(productQb),
      };
      const orderRepo = {
        save: jest.fn(),
      };
      const query = jest.fn().mockResolvedValueOnce([[], 0]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Product) return productRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({ shoppingPlanId: SHOPPING_PLAN_ID }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.CONFLICT,
        ERROR_CODES.INSUFFICIENT_STOCK,
      );
      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(shoppingPlanRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('nên rollback transaction và không cập nhật shopping_plans khi điểm không đủ (400 POINTS_NOT_ENOUGH)', async () => {
      const { service, dataSource } = createServiceHarness();
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 5 })),
        createQueryBuilder: jest.fn(),
      };
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockShoppingPlan()),
        createQueryBuilder: jest.fn(),
      };
      const orderRepo = {
        save: jest.fn(),
      };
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
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(
        CreateOrderDto,
        createValidCreateOrderPayload({
          shoppingPlanId: SHOPPING_PLAN_ID,
          usedPoints: 10,
        }),
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.POINTS_NOT_ENOUGH,
      );
      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(shoppingPlanRepo.createQueryBuilder).not.toHaveBeenCalled();
    });
  });
});

describe('T-412: Agent Direct COD, Cancel theo Token & order.placed_by_agent (FR-032, FR-033, BR-033, BR-034, NFR-017, ADR-019)', () => {
  const AGENT_TOKEN_ID = '80000000-0000-4000-8000-000000000001';
  const OTHER_AGENT_TOKEN_ID = '80000000-0000-4000-8000-000000000002';
  const FUTURE_EXPIRES_AT = new Date('2027-01-30T00:00:00.000Z');

  function createMockAgentToken(overrides: Partial<AgentToken> = {}): AgentToken {
    return {
      id: AGENT_TOKEN_ID,
      userId: USER_ID,
      user: createMockUser(),
      name: 'Claude Shopping Agent',
      tokenPrefix: 'ps_agent_1234',
      tokenHash: 'a'.repeat(64),
      scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
      allowUsePoints: false,
      maxOrdersPerDay: 5,
      maxOrderSubtotal: 2_000_000,
      shippingReceiverName: 'Trần Thị Agent',
      shippingPhone: '0987654321',
      shippingAddress: '456 Lê Lợi, Quận 1, TP. Hồ Chí Minh',
      expiresAt: FUTURE_EXPIRES_AT,
      lastUsedAt: null,
      revokedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function createPatAuthContext(overrides: Partial<AgentToken> = {}): AuthContext {
    const token = createMockAgentToken(overrides);
    return {
      type: 'PAT',
      token: {
        id: token.id,
        userId: token.userId,
        name: token.name,
        tokenPrefix: token.tokenPrefix,
        scopes: token.scopes,
        allowUsePoints: token.allowUsePoints,
        maxOrdersPerDay: token.maxOrdersPerDay,
        maxOrderSubtotal: token.maxOrderSubtotal,
        shippingReceiverName: token.shippingReceiverName,
        shippingPhone: token.shippingPhone,
        shippingAddress: token.shippingAddress,
        expiresAt: token.expiresAt,
      },
    };
  }

  function createMockPlanItem(overrides: Partial<ShoppingPlanItem> = {}): ShoppingPlanItem {
    return {
      id: '71000000-0000-4000-8000-000000000001',
      planId: SHOPPING_PLAN_ID,
      plan: {} as ShoppingPlan,
      productId: PRODUCT_ID_A,
      product: {} as Product,
      quantity: 1,
      rationale: 'Phù hợp ban công ít nắng',
      warnings: [],
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function createMockAgentShoppingPlan(overrides: Partial<ShoppingPlan> = {}): ShoppingPlan {
    return {
      id: SHOPPING_PLAN_ID,
      userId: USER_ID,
      user: createMockUser(),
      title: 'Kế hoạch Agent COD',
      spaceProfile: null,
      budgetVnd: 1_000_000,
      status: ShoppingPlanStatus.DRAFT,
      convertedOrderId: null,
      convertedOrder: null,
      notes: null,
      items: [createMockPlanItem()],
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function createDailyCountQb(count: number) {
    return {
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getCount: jest.fn().mockResolvedValue(count),
    };
  }

  function createAgentPlanUpdateQb(affected: number) {
    return {
      update: jest.fn().mockReturnThis(),
      set: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      execute: jest.fn().mockResolvedValue({ affected }),
    };
  }

  describe('Order entity & CreateOrderDto (P4 Agent COD)', () => {
    it('nên ánh xạ createdByAgentTokenId & quan hệ createdByAgentToken (ON DELETE SET NULL) trên Order entity', () => {
      const storage = getMetadataArgsStorage();
      const columns = storage.columns.filter((c) => c.target === Order);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      const tokenIdCol = columnMap.get('createdByAgentTokenId');
      expect(tokenIdCol?.options.type).toBe('uuid');
      expect(tokenIdCol?.options.nullable).toBe(true);

      const relation = storage.relations.find(
        (r) => r.target === Order && r.propertyName === 'createdByAgentToken',
      );
      expect(relation?.relationType).toBe('many-to-one');
      expect(relation?.options?.onDelete).toBe('SET NULL');
      expect(relation?.options?.nullable).toBe(true);
      const relationType = relation?.type as (() => unknown) | undefined;
      expect(typeof relationType === 'function' ? relationType() : null).toBe(AgentToken);

      const joinColumn = storage.joinColumns.find(
        (j) => j.target === Order && j.propertyName === 'createdByAgentToken',
      );
      expect(joinColumn?.name).toBe('created_by_agent_token_id');
    });

    it('nên cho phép CreateOrderDto bỏ qua items/receiverName/phone/address khi gửi qua Agent PAT nhưng vẫn chặn null & mass assignment createdByAgentTokenId', async () => {
      const validationPipe = createGlobalValidationPipe();

      const validAgentDto = (await validationPipe.transform(
        { shoppingPlanId: SHOPPING_PLAN_ID },
        { type: 'body', metatype: CreateOrderDto },
      )) as CreateOrderDto;
      expect(validAgentDto.shoppingPlanId).toBe(SHOPPING_PLAN_ID);
      expect(validAgentDto.items).toBeUndefined();
      expect(validAgentDto.receiverName).toBeUndefined();
      expect(validAgentDto.phone).toBeUndefined();
      expect(validAgentDto.address).toBeUndefined();

      for (const nullField of ['items', 'receiverName', 'phone', 'address']) {
        await expectAppError(
          () =>
            validationPipe.transform(
              { shoppingPlanId: SHOPPING_PLAN_ID, [nullField]: null },
              { type: 'body', metatype: CreateOrderDto },
            ),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      }

      await expectAppError(
        () =>
          validationPipe.transform(
            {
              shoppingPlanId: SHOPPING_PLAN_ID,
              createdByAgentTokenId: AGENT_TOKEN_ID,
            },
            { type: 'body', metatype: CreateOrderDto },
          ),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it.each([
      ['items', { items: undefined }],
      ['receiverName', { receiverName: undefined }],
      ['phone', { phone: undefined }],
      ['address', { address: undefined }],
    ])('nên ném 400 VALIDATION_ERROR khi Web JWT bỏ qua %s', async (_field, override) => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(CreateOrderDto, createValidCreateOrderPayload(override));

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', { type: 'JWT' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('OrdersService.createCustomerOrder (Agent PAT scope order)', () => {
    it.each([
      ['items', { items: [{ productId: PRODUCT_ID_A, quantity: 1 }] }],
      ['receiverName', { receiverName: 'Nguyễn Văn A' }],
      ['phone', { phone: '0912345678' }],
      ['address', { address: '123 Nguyễn Huệ, Q1' }],
    ])(
      'nên ném 400 VALIDATION_ERROR khi PAT gửi kèm %s (FR-032, BR-033)',
      async (_field, override) => {
        const { service, dataSource } = createServiceHarness();
        const dto = plainToInstance(CreateOrderDto, {
          shoppingPlanId: SHOPPING_PLAN_ID,
          ...override,
        });

        await expectAppError(
          () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext()),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        expect(dataSource.transaction).not.toHaveBeenCalled();
      },
    );

    it('nên ném 400 VALIDATION_ERROR khi PAT không truyền shoppingPlanId', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(CreateOrderDto, {
        paymentMethod: PaymentMethod.COD,
      });

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext()),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên ném 403 AGENT_PAYMENT_METHOD_NOT_ALLOWED khi PAT đặt đơn VNPAY (BR-033)', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
        paymentMethod: PaymentMethod.VNPAY,
      });

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext()),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.AGENT_PAYMENT_METHOD_NOT_ALLOWED,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên ném 403 AGENT_POINTS_NOT_ALLOWED khi PAT truyền usedPoints > 0 với allowUsePoints = false (BR-033)', async () => {
      const { service, dataSource } = createServiceHarness();
      const dto = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
        usedPoints: 10,
      });

      await expectAppError(
        () =>
          service.createCustomerOrder(
            USER_ID,
            dto,
            '127.0.0.1',
            createPatAuthContext({ allowUsePoints: false }),
          ),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.AGENT_POINTS_NOT_ALLOWED,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('nên khóa theo đúng thứ tự agent_tokens -> users -> shopping_plans -> products ASC (NFR-017, ADR-019)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const executionOrder: string[] = [];

      const agentTokenRepo = {
        findOne: jest.fn().mockImplementation(() => {
          executionOrder.push('lock:agent_token');
          return Promise.resolve(createMockAgentToken());
        }),
      };
      const userRepo = {
        findOne: jest.fn().mockImplementation(() => {
          executionOrder.push('lock:user');
          return Promise.resolve(createMockUser({ greenPoints: 0 }));
        }),
      };
      const planUpdateQb = createAgentPlanUpdateQb(1);
      planUpdateQb.execute.mockImplementation(() => {
        executionOrder.push('update:shopping_plan');
        return Promise.resolve({ affected: 1 });
      });
      const shoppingPlanRepo = {
        findOne: jest.fn().mockImplementation(() => {
          executionOrder.push('lock:shopping_plan');
          return Promise.resolve(
            createMockAgentShoppingPlan({
              items: [
                createMockPlanItem({ productId: PRODUCT_ID_B, quantity: 1 }),
                createMockPlanItem({
                  id: '71000000-0000-4000-8000-000000000002',
                  productId: PRODUCT_ID_A,
                  quantity: 1,
                }),
              ],
            }),
          );
        }),
        createQueryBuilder: jest.fn().mockReturnValue(planUpdateQb),
      };
      const dailyCountQb = createDailyCountQb(0);
      const savedOrder = createMockOrder({
        createdByAgentTokenId: AGENT_TOKEN_ID,
        subtotal: 450_000,
        shippingFee: 50_000,
        totalAmount: 500_000,
      });
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(dailyCountQb),
        save: jest.fn().mockImplementation(() => {
          executionOrder.push('save:order');
          return Promise.resolve(savedOrder);
        }),
      };
      const orderItemRepo = {
        save: jest.fn().mockImplementation(() => {
          executionOrder.push('save:order_items');
          return Promise.resolve([
            createMockOrderItem({ productId: PRODUCT_ID_A }),
            createMockOrderItem({ id: ORDER_ITEM_ID_2, productId: PRODUCT_ID_B }),
          ]);
        }),
      };
      const query = jest.fn().mockImplementation((_sql: string, params: [number, string]) => {
        executionOrder.push(`update:product:${params[1]}`);
        return Promise.resolve([
          [
            {
              id: params[1],
              name: params[1] === PRODUCT_ID_A ? 'Cây A' : 'Cây B',
              price: 225_000,
              product_type: ProductType.PLANT,
              size: ProductSize.LARGE,
            },
          ],
          1,
        ]);
      });

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          throw new Error(`Unexpected repository access: ${String(entity)}`);
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
      });

      await service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext());

      expect(executionOrder).toEqual([
        'lock:agent_token',
        'lock:user',
        'lock:shopping_plan',
        `update:product:${PRODUCT_ID_A}`,
        `update:product:${PRODUCT_ID_B}`,
        'save:order',
        'save:order_items',
        'update:shopping_plan',
      ]);
      expect(agentTokenRepo.findOne).toHaveBeenCalledWith({
        where: { id: AGENT_TOKEN_ID, userId: USER_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(emitSpy).toHaveBeenCalledTimes(1);
    });

    it('nên ném 429 AGENT_DAILY_ORDER_LIMIT_EXCEEDED khi đạt maxOrdersPerDay trong ngày lịch GMT+7 (kể cả đơn đã hủy) (BR-033, NFR-019)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const dailyCountQb = createDailyCountQb(2);
      const agentTokenRepo = {
        findOne: jest.fn().mockResolvedValue(createMockAgentToken({ maxOrdersPerDay: 2 })),
      };
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(dailyCountQb),
      };
      const userRepo = {
        findOne: jest.fn(),
      };

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === Order) return orderRepo;
          if (entity === User) return userRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, { shoppingPlanId: SHOPPING_PLAN_ID });
      const error = await expectAppError(
        () =>
          service.createCustomerOrder(
            USER_ID,
            dto,
            '127.0.0.1',
            createPatAuthContext({ maxOrdersPerDay: 2 }),
          ),
        HttpStatus.TOO_MANY_REQUESTS,
        ERROR_CODES.AGENT_DAILY_ORDER_LIMIT_EXCEEDED,
      );

      expect(error.details).toEqual({ maxOrdersPerDay: 2, todayOrdersCount: 2 });
      expect(dailyCountQb.where).toHaveBeenCalledWith('order.createdByAgentTokenId = :tokenId', {
        tokenId: AGENT_TOKEN_ID,
      });
      expect(dailyCountQb.andWhere).toHaveBeenCalledWith('order.createdAt >= :startUtc', {
        startUtc: expect.any(Date) as Date,
      });
      expect(dailyCountQb.andWhere).toHaveBeenCalledWith('order.createdAt < :endUtc', {
        endUtc: expect.any(Date) as Date,
      });
      // Không lọc bỏ đơn đã hủy -> chỉ có 1 where + 2 andWhere
      expect(dailyCountQb.andWhere).toHaveBeenCalledTimes(2);
      expect(userRepo.findOne).not.toHaveBeenCalled();
      expect(emitSpy).not.toHaveBeenCalled();
    });

    it('nên ném 403 AGENT_ORDER_AMOUNT_EXCEEDED khi subtotal > maxOrderSubtotal (kể cả khi usedPoints giảm totalAmount) (BR-033)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const agentTokenRepo = {
        findOne: jest.fn().mockResolvedValue(
          createMockAgentToken({
            allowUsePoints: true,
            maxOrderSubtotal: 300_000,
          }),
        ),
      };
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 100 })),
      };
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(
          createMockAgentShoppingPlan({
            items: [createMockPlanItem({ productId: PRODUCT_ID_A, quantity: 2 })],
          }),
        ),
      };
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(createDailyCountQb(0)),
        save: jest.fn(),
      };
      const query = jest.fn().mockResolvedValueOnce([
        [
          {
            id: PRODUCT_ID_A,
            name: 'Cây Monstera',
            price: 200_000,
            product_type: ProductType.PLANT,
            size: ProductSize.LARGE,
          },
        ],
        1,
      ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
        usedPoints: 40, // subtotal = 400_000 > 300_000 dù giảm 40_000đ
      });

      const error = await expectAppError(
        () =>
          service.createCustomerOrder(
            USER_ID,
            dto,
            '127.0.0.1',
            createPatAuthContext({ allowUsePoints: true, maxOrderSubtotal: 300_000 }),
          ),
        HttpStatus.FORBIDDEN,
        ERROR_CODES.AGENT_ORDER_AMOUNT_EXCEEDED,
      );

      expect(error.details).toEqual({
        subtotal: 400_000,
        maxOrderSubtotal: 300_000,
      });
      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(emitSpy).not.toHaveBeenCalled();
    });

    it('nên ném 404 NOT_FOUND khi shoppingPlan thuộc user khác và 409 SHOPPING_PLAN_NOT_DRAFT khi plan không ở trạng thái DRAFT', async () => {
      const { service, dataSource } = createServiceHarness();
      const agentTokenRepo = {
        findOne: jest.fn().mockResolvedValue(createMockAgentToken()),
      };
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser()),
      };
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(createDailyCountQb(0)),
      };
      const shoppingPlanRepo = {
        findOne: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(
            createMockAgentShoppingPlan({ status: ShoppingPlanStatus.CONVERTED }),
          ),
      };

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CreateOrderDto, { shoppingPlanId: SHOPPING_PLAN_ID });

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext()),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      await expectAppError(
        () => service.createCustomerOrder(USER_ID, dto, '127.0.0.1', createPatAuthContext()),
        HttpStatus.CONFLICT,
        ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
      );
    });

    it('nên tạo đơn COD thành công từ shopping_plan_items & địa chỉ cố định của token, chuyển plan DRAFT -> CONVERTED, lưu createdByAgentTokenId và phát order.placed_by_agent sau commit (FR-032, FR-033, BR-034)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const token = createMockAgentToken();

      const agentTokenRepo = {
        findOne: jest.fn().mockResolvedValue(token),
      };
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 0 })),
      };
      const planUpdateQb = createAgentPlanUpdateQb(1);
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockAgentShoppingPlan()),
        createQueryBuilder: jest.fn().mockReturnValue(planUpdateQb),
      };
      const savedOrder = createMockOrder({
        receiverName: token.shippingReceiverName ?? '',
        phone: token.shippingPhone ?? '',
        address: token.shippingAddress ?? '',
        subtotal: 200_000,
        shippingFee: 50_000,
        usedPoints: 0,
        discountAmount: 0,
        earnedPoints: 10,
        totalAmount: 250_000,
        createdByAgentTokenId: AGENT_TOKEN_ID,
      });
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(createDailyCountQb(0)),
        save: jest.fn().mockResolvedValue(savedOrder),
      };
      const orderItemRepo = {
        save: jest.fn().mockResolvedValue([createMockOrderItem()]),
      };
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
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === OrderItem) return orderItemRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;

      let emitCalledInsideTx = false;
      dataSource.transaction = jest.fn(
        async <T>(cb: (m: EntityManager) => Promise<T>): Promise<T> => {
          const res = await cb(manager);
          emitCalledInsideTx = emitSpy.mock.calls.length > 0;
          return res;
        },
      );

      const dto = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
      });

      const result = await service.createCustomerOrder(
        USER_ID,
        dto,
        '127.0.0.1',
        createPatAuthContext(),
      );

      expect(emitCalledInsideTx).toBe(false);
      expect(orderRepo.save).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          receiverName: token.shippingReceiverName,
          phone: token.shippingPhone,
          address: token.shippingAddress,
          paymentMethod: PaymentMethod.COD,
          createdByAgentTokenId: AGENT_TOKEN_ID,
        }),
      );
      expect(planUpdateQb.set).toHaveBeenCalledWith({
        status: ShoppingPlanStatus.CONVERTED,
        convertedOrderId: ORDER_ID,
      });
      expect(emitSpy).toHaveBeenCalledTimes(1);
      expect(emitSpy).toHaveBeenCalledWith(ORDER_PLACED_BY_AGENT_EVENT, {
        orderId: ORDER_ID,
        userId: USER_ID,
        tokenId: AGENT_TOKEN_ID,
        tokenName: token.name,
        totalAmount: 250_000,
      });
      expect(result.createdByAgentTokenId).toBe(AGENT_TOKEN_ID);
      expect(result.receiverName).toBe(token.shippingReceiverName);
    });

    it('không nên phát order.placed_by_agent khi transaction rollback (INSUFFICIENT_STOCK / POINTS_NOT_ENOUGH)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const agentTokenRepo = {
        findOne: jest.fn().mockResolvedValue(createMockAgentToken({ allowUsePoints: true })),
      };
      const userRepo = {
        findOne: jest.fn().mockResolvedValue(createMockUser({ greenPoints: 0 })),
      };
      const shoppingPlanRepo = {
        findOne: jest.fn().mockResolvedValue(createMockAgentShoppingPlan()),
      };
      const orderRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(createDailyCountQb(0)),
        save: jest.fn(),
      };
      const productQb = {
        leftJoinAndSelect: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        getOne: jest.fn().mockResolvedValue({
          id: PRODUCT_ID_A,
          isActive: true,
          category: { id: CATEGORY_ID, isActive: true } as Category,
        }),
      };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(productQb),
      };
      const query = jest
        .fn()
        // Case 1: INSUFFICIENT_STOCK
        .mockResolvedValueOnce([[], 0])
        // Case 2: stock ok, sau đó fail POINTS_NOT_ENOUGH
        .mockResolvedValueOnce([
          [
            {
              id: PRODUCT_ID_A,
              name: 'Cây Monstera',
              price: 200_000,
              product_type: ProductType.PLANT,
              size: ProductSize.LARGE,
            },
          ],
          1,
        ]);

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === AgentToken) return agentTokenRepo;
          if (entity === User) return userRepo;
          if (entity === ShoppingPlan) return shoppingPlanRepo;
          if (entity === Order) return orderRepo;
          if (entity === Product) return productRepo;
          return {};
        }),
        query,
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto1 = plainToInstance(CreateOrderDto, { shoppingPlanId: SHOPPING_PLAN_ID });
      await expectAppError(
        () =>
          service.createCustomerOrder(
            USER_ID,
            dto1,
            '127.0.0.1',
            createPatAuthContext({ allowUsePoints: true }),
          ),
        HttpStatus.CONFLICT,
        ERROR_CODES.INSUFFICIENT_STOCK,
      );

      const dto2 = plainToInstance(CreateOrderDto, {
        shoppingPlanId: SHOPPING_PLAN_ID,
        usedPoints: 5,
      });
      await expectAppError(
        () =>
          service.createCustomerOrder(
            USER_ID,
            dto2,
            '127.0.0.1',
            createPatAuthContext({ allowUsePoints: true }),
          ),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.POINTS_NOT_ENOUGH,
      );

      expect(orderRepo.save).not.toHaveBeenCalled();
      expect(emitSpy).not.toHaveBeenCalled();
    });
  });

  describe('OrdersService.cancelByCustomer (Agent PAT isolation)', () => {
    it('nên ném 404 NOT_FOUND khi PAT hủy đơn thuộc user khác (BR-033, BR-036)', async () => {
      const { service, dataSource } = createServiceHarness();
      const orderRepo = {
        findOne: jest.fn().mockResolvedValue(null),
      };
      const manager = {
        getRepository: jest.fn().mockReturnValue(orderRepo),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CancelOrderDto, { cancelReason: 'Đổi ý' });

      await expectAppError(
        () => service.cancelByCustomer(USER_ID, ORDER_ID, dto, createPatAuthContext()),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });

    it.each([
      ['đơn tạo từ Web JWT (createdByAgentTokenId = null)', null],
      ['đơn tạo từ PAT khác (createdByAgentTokenId != token.id)', OTHER_AGENT_TOKEN_ID],
    ])(
      'nên ném 403 AGENT_ORDER_CANCEL_FORBIDDEN khi PAT hủy %s (FR-032, BR-033)',
      async (_label, createdByAgentTokenId) => {
        const { service, dataSource } = createServiceHarness();
        const orderRepo = {
          findOne: jest.fn().mockResolvedValue(createMockOrder({ createdByAgentTokenId })),
          createQueryBuilder: jest.fn(),
        };
        const manager = {
          getRepository: jest.fn().mockReturnValue(orderRepo),
        } as unknown as EntityManager;
        dataSource.transaction = mockTransaction(manager);

        const dto = plainToInstance(CancelOrderDto, { cancelReason: 'Đổi ý' });

        await expectAppError(
          () => service.cancelByCustomer(USER_ID, ORDER_ID, dto, createPatAuthContext()),
          HttpStatus.FORBIDDEN,
          ERROR_CODES.AGENT_ORDER_CANCEL_FORBIDDEN,
        );
        expect(orderRepo.createQueryBuilder).not.toHaveBeenCalled();
      },
    );

    it('nên hủy thành công đơn PENDING & UNPAID do chính PAT đó tạo và hoàn kho/điểm (BR-022, BR-033)', async () => {
      const { service, dataSource, eventEmitter } = createServiceHarness();
      const emitSpy = jest.spyOn(eventEmitter, 'emit');
      const patOrder = createMockOrder({
        createdByAgentTokenId: AGENT_TOKEN_ID,
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.UNPAID,
        usedPoints: 10,
        items: [createMockOrderItem({ productId: PRODUCT_ID_A, quantity: 2 })],
      });
      const cancelledOrder = createMockOrder({
        ...patOrder,
        orderStatus: OrderStatus.CANCELLED,
        cancelledBy: CancelledBy.CUSTOMER,
        cancelReason: 'Agent hủy theo yêu cầu',
      });

      const orderUpdateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        returning: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({
          affected: 1,
          raw: [{ id: ORDER_ID, order_status: OrderStatus.CANCELLED }],
        }),
      };
      const orderRepo = {
        findOne: jest.fn().mockResolvedValueOnce(patOrder).mockResolvedValueOnce(cancelledOrder),
        createQueryBuilder: jest.fn().mockReturnValue(orderUpdateQb),
      };
      const userUpdateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const userRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(userUpdateQb),
      };
      const productUpdateQb = {
        update: jest.fn().mockReturnThis(),
        set: jest.fn().mockReturnThis(),
        where: jest.fn().mockReturnThis(),
        setParameter: jest.fn().mockReturnThis(),
        execute: jest.fn().mockResolvedValue({ affected: 1 }),
      };
      const productRepo = {
        createQueryBuilder: jest.fn().mockReturnValue(productUpdateQb),
      };

      const manager = {
        getRepository: jest.fn((entity: unknown) => {
          if (entity === Order) return orderRepo;
          if (entity === User) return userRepo;
          if (entity === Product) return productRepo;
          return {};
        }),
      } as unknown as EntityManager;
      dataSource.transaction = mockTransaction(manager);

      const dto = plainToInstance(CancelOrderDto, { cancelReason: 'Agent hủy theo yêu cầu' });
      const result = await service.cancelByCustomer(USER_ID, ORDER_ID, dto, createPatAuthContext());

      expect(result.orderStatus).toBe(OrderStatus.CANCELLED);
      expect(result.cancelledBy).toBe(CancelledBy.CUSTOMER);
      expect(result.createdByAgentTokenId).toBe(AGENT_TOKEN_ID);
      expect(userUpdateQb.execute).toHaveBeenCalledTimes(1);
      expect(productUpdateQb.execute).toHaveBeenCalledTimes(1);
      expect(emitSpy).not.toHaveBeenCalled();
    });
  });

  describe('OrdersController (authContext delegation)', () => {
    it('nên truyền authContext từ @CurrentAuthContext() xuống createCustomerOrder và cancelByCustomer khi có authContext', async () => {
      const createdDto = { id: ORDER_ID, createdByAgentTokenId: AGENT_TOKEN_ID };
      const cancelledDto = { id: ORDER_ID, orderStatus: OrderStatus.CANCELLED };
      const mockService = {
        createCustomerOrder: jest.fn().mockResolvedValue(createdDto),
        cancelByCustomer: jest.fn().mockResolvedValue(cancelledDto),
      };
      const controller = new OrdersController(mockService as unknown as OrdersService);
      const user: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.local',
        role: UserRole.CUSTOMER,
      };
      const patContext = createPatAuthContext();
      const createDto = plainToInstance(CreateOrderDto, { shoppingPlanId: SHOPPING_PLAN_ID });
      const cancelDto = plainToInstance(CancelOrderDto, { cancelReason: 'Hủy đơn' });

      await expect(controller.create(user, createDto, '203.0.113.42', patContext)).resolves.toBe(
        createdDto,
      );
      expect(mockService.createCustomerOrder).toHaveBeenCalledWith(
        USER_ID,
        createDto,
        '203.0.113.42',
        patContext,
      );

      await expect(controller.cancel(user, ORDER_ID, cancelDto, patContext)).resolves.toBe(
        cancelledDto,
      );
      expect(mockService.cancelByCustomer).toHaveBeenCalledWith(
        USER_ID,
        ORDER_ID,
        cancelDto,
        patContext,
      );
    });
  });
});
