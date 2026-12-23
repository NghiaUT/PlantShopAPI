import { CallHandler, ExecutionContext, HttpStatus, Logger } from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { BYPASS_ENVELOPE_KEY } from '../../common/decorators/bypass-envelope.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { TransformResponseInterceptor } from '../../common/interceptors/transform-response.interceptor';
import { hmacSha512Hex } from '../../common/utils/crypto.util';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { SYSTEM_CANCEL_REASONS } from '../orders/orders.constants';
import { OrderStateTransitionGuard } from '../orders/services/order-state-transition.guard';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { PaymentsController } from './payments.controller';
import { VNPAY_IPN_RESPONSES } from './payments.constants';
import { PaymentsService, type VnpayRawQuery } from './payments.service';

const TEST_HASH_SECRET = 'test-vnpay-hash-secret-123456';

function signVnpayQuery(params: Record<string, string>, secret = TEST_HASH_SECRET): VnpayRawQuery {
  const sorted = new URLSearchParams();
  for (const key of Object.keys(params)
    .filter((k) => k !== 'vnp_SecureHash' && k !== 'vnp_SecureHashType')
    .sort()) {
    sorted.append(key, params[key]);
  }
  return {
    ...params,
    vnp_SecureHash: hmacSha512Hex(secret, sorted.toString()),
  };
}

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

interface MockUpdateBuilder {
  update: jest.Mock;
  set: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  setParameter: jest.Mock;
  returning: jest.Mock;
  execute: jest.Mock;
}

function createMockUpdateBuilder(affected = 1): MockUpdateBuilder {
  const builder: MockUpdateBuilder = {
    update: jest.fn(),
    set: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    setParameter: jest.fn(),
    returning: jest.fn(),
    execute: jest.fn().mockResolvedValue({ affected, raw: [], generatedMaps: [] }),
  };
  builder.update.mockReturnValue(builder);
  builder.set.mockReturnValue(builder);
  builder.where.mockReturnValue(builder);
  builder.andWhere.mockReturnValue(builder);
  builder.setParameter.mockReturnValue(builder);
  builder.returning.mockReturnValue(builder);
  return builder;
}

function createTestOrder(overrides: Partial<Order> = {}): Order {
  const order = new Order();
  order.id = 'order-uuid-1';
  order.userId = 'user-uuid-1';
  order.paymentMethod = PaymentMethod.VNPAY;
  order.orderStatus = OrderStatus.PENDING;
  order.paymentStatus = PaymentStatus.UNPAID;
  order.totalAmount = 250000;
  order.vnpTxnRef = 'TXN_20261219_001';
  order.vnpTransactionNo = null;
  order.vnpPayDate = null;
  order.cancelledBy = null;
  order.cancelReason = null;
  order.items = [
    {
      id: 'oi-2',
      orderId: 'order-uuid-1',
      productId: 'prod-bbb',
      quantity: 2,
    } as OrderItem,
    {
      id: 'oi-1',
      orderId: 'order-uuid-1',
      productId: 'prod-aaa',
      quantity: 1,
    } as OrderItem,
  ];
  return Object.assign(order, overrides);
}

describe('PaymentsService & PaymentsController (T-207)', () => {
  let service: PaymentsService;
  let orderFindOne: jest.Mock;
  let lockedOrderFindOne: jest.Mock;
  let orderItemFind: jest.Mock;
  let orderUpdateBuilder: MockUpdateBuilder;
  let productUpdateBuilder: MockUpdateBuilder;
  let userUpdateBuilder: MockUpdateBuilder;
  let restoreProductIdsOrder: string[];
  let mockManager: EntityManager;
  let transaction: jest.Mock;
  let configGetOrThrow: jest.Mock;
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    orderFindOne = jest.fn();
    lockedOrderFindOne = jest.fn();
    orderItemFind = jest.fn().mockResolvedValue(createTestOrder().items);
    orderUpdateBuilder = createMockUpdateBuilder(1);
    productUpdateBuilder = createMockUpdateBuilder(1);
    userUpdateBuilder = createMockUpdateBuilder(1);
    restoreProductIdsOrder = [];

    productUpdateBuilder.where.mockImplementation(
      (_clause: string, params?: Record<string, unknown>) => {
        if (params && typeof params.id === 'string') {
          restoreProductIdsOrder.push(params.id);
        }
        return productUpdateBuilder;
      },
    );

    mockManager = {
      createQueryBuilder: jest.fn().mockReturnValue(orderUpdateBuilder),
      getRepository: jest.fn((entity: unknown) => {
        if (entity === Order) {
          return { findOne: lockedOrderFindOne };
        }
        if (entity === OrderItem) {
          return { find: orderItemFind };
        }
        if (entity === Product) {
          return {
            createQueryBuilder: jest.fn().mockReturnValue(productUpdateBuilder),
          };
        }
        if (entity === User) {
          return {
            createQueryBuilder: jest.fn().mockReturnValue(userUpdateBuilder),
          };
        }
        return {};
      }),
    } as unknown as EntityManager;

    transaction = jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
      cb(mockManager),
    );

    configGetOrThrow = jest.fn((key: string) => {
      if (key === 'VNP_HASH_SECRET') {
        return TEST_HASH_SECRET;
      }
      throw new Error(`Unexpected config key: ${key}`);
    });

    const orderRepo = {
      findOne: orderFindOne,
    } as unknown as Repository<Order>;
    const dataSource = { transaction } as unknown as DataSource;
    const configService = { getOrThrow: configGetOrThrow } as unknown as ConfigService;
    const guard = new OrderStateTransitionGuard();

    service = new PaymentsService(orderRepo, dataSource, configService, guard);
    loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('verifyVnpaySignature', () => {
    it('should return true when vnp_SecureHash matches HMAC-SHA512 of sorted params (BR-023)', () => {
      const signed = signVnpayQuery({
        vnp_TxnRef: 'TXN_001',
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });

      expect(service.verifyVnpaySignature(signed)).toBe(true);
      expect(
        service.verifyVnpaySignature({
          ...signed,
          vnp_SecureHash: `  ${String(signed.vnp_SecureHash).toUpperCase()}  `,
        }),
      ).toBe(true);
    });

    it('should exclude vnp_SecureHash and vnp_SecureHashType when computing signature', () => {
      const signed = signVnpayQuery({
        vnp_Amount: '10000000',
        vnp_TxnRef: 'TXN_002',
      });

      expect(
        service.verifyVnpaySignature({
          ...signed,
          vnp_SecureHashType: 'SHA512',
        }),
      ).toBe(true);
    });

    it('should return false when vnp_SecureHash is missing, empty, tampered, wrong length, or query contains arrays (BR-023)', () => {
      const signed = signVnpayQuery({
        vnp_Amount: '10000000',
        vnp_TxnRef: 'TXN_003',
      });

      expect(service.verifyVnpaySignature({ vnp_Amount: '10000000' })).toBe(false);
      expect(service.verifyVnpaySignature({ ...signed, vnp_SecureHash: '   ' })).toBe(false);
      expect(service.verifyVnpaySignature({ ...signed, vnp_SecureHash: 'short' })).toBe(false);
      expect(service.verifyVnpaySignature({ ...signed, vnp_Amount: '99999999' })).toBe(false);
      expect(
        service.verifyVnpaySignature({
          ...signed,
          vnp_TxnRef: ['TXN_003', 'TXN_004'],
        }),
      ).toBe(false);
      expect(service.verifyVnpaySignature(null as unknown as VnpayRawQuery)).toBe(false);
    });
  });

  describe('handleVnpayIpn', () => {
    it('should return RspCode 97 when HMAC-SHA512 signature is invalid (BR-023 step 1)', async () => {
      const result = await service.handleVnpayIpn({
        vnp_TxnRef: 'TXN_MISSING',
        vnp_Amount: '25000000',
        vnp_SecureHash: 'invalid-hash',
      });

      expect(result).toEqual(VNPAY_IPN_RESPONSES.INVALID_CHECKSUM);
      expect(orderFindOne).not.toHaveBeenCalled();
      expect(transaction).not.toHaveBeenCalled();
    });

    it('should return RspCode 01 when vnp_TxnRef is missing or order is not found (BR-023 step 2)', async () => {
      const missingRefQuery = signVnpayQuery({
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });
      expect(await service.handleVnpayIpn(missingRefQuery)).toEqual(
        VNPAY_IPN_RESPONSES.ORDER_NOT_FOUND,
      );

      orderFindOne.mockResolvedValueOnce(null);
      lockedOrderFindOne.mockResolvedValueOnce(null);
      const unknownOrderQuery = signVnpayQuery({
        vnp_TxnRef: 'TXN_UNKNOWN',
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });
      expect(await service.handleVnpayIpn(unknownOrderQuery)).toEqual(
        VNPAY_IPN_RESPONSES.ORDER_NOT_FOUND,
      );
      expect(lockedOrderFindOne).toHaveBeenCalledWith({
        where: { vnpTxnRef: 'TXN_UNKNOWN' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(orderUpdateBuilder.execute).not.toHaveBeenCalled();
    });

    it('should return RspCode 04 when vnp_Amount is invalid or does not equal totalAmount * 100 (BR-023 step 3)', async () => {
      const order = createTestOrder({ totalAmount: 250000 });
      lockedOrderFindOne.mockResolvedValue(order);

      const nonNumericAmount = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '250000.50',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });
      expect(await service.handleVnpayIpn(nonNumericAmount)).toEqual(
        VNPAY_IPN_RESPONSES.INVALID_AMOUNT,
      );

      const mismatchedAmount = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '250000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });
      expect(await service.handleVnpayIpn(mismatchedAmount)).toEqual(
        VNPAY_IPN_RESPONSES.INVALID_AMOUNT,
      );
      expect(orderUpdateBuilder.execute).not.toHaveBeenCalled();
    });

    it('should update PENDING/UNPAID -> PENDING/PAID and save vnpTransactionNo & vnpPayDate returning RspCode 00 (BR-022 #8)', async () => {
      const order = createTestOrder();
      lockedOrderFindOne.mockResolvedValueOnce(order);

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
        vnp_TransactionNo: '14567890',
        vnp_PayDate: '20261219103000',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(orderUpdateBuilder.set).toHaveBeenCalledWith({
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
        vnpTransactionNo: '14567890',
        vnpPayDate: '20261219103000',
      });
      expect(orderUpdateBuilder.andWhere).toHaveBeenCalledWith('order_status = :guardOrderStatus', {
        guardOrderStatus: OrderStatus.PENDING,
      });
      expect(orderUpdateBuilder.andWhere).toHaveBeenCalledWith(
        'payment_status = :guardPaymentStatus',
        { guardPaymentStatus: PaymentStatus.UNPAID },
      );
      expect(productUpdateBuilder.execute).not.toHaveBeenCalled();
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('should update PENDING/UNPAID -> CANCELLED/FAILED, restore stock sorted by productId ASC without emitting product.restocked, and return RspCode 00 (BR-022 #9, BR-017)', async () => {
      const order = createTestOrder();
      lockedOrderFindOne.mockResolvedValueOnce(order);

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '25000000',
        vnp_ResponseCode: '24',
        vnp_TransactionStatus: '02',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);
      expect(orderItemFind).toHaveBeenCalledWith({ where: { orderId: order.id } });
      expect(orderUpdateBuilder.set).toHaveBeenCalledWith({
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.FAILED,
        cancelledBy: CancelledBy.SYSTEM,
        cancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_FAILED,
      });
      expect(productUpdateBuilder.execute).toHaveBeenCalledTimes(2);
      expect(restoreProductIdsOrder).toEqual(['prod-aaa', 'prod-bbb']);
    });

    it('should treat vnp_ResponseCode=00 with vnp_TransactionStatus!=00 as payment failure (FR-021, BR-023)', async () => {
      const order = createTestOrder();
      lockedOrderFindOne.mockResolvedValueOnce(order);

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '01',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);
      expect(orderUpdateBuilder.set).toHaveBeenCalledWith(
        expect.objectContaining({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.FAILED,
          cancelledBy: CancelledBy.SYSTEM,
          cancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_FAILED,
        }),
      );
      expect(productUpdateBuilder.execute).toHaveBeenCalledTimes(2);
    });

    it.each([PaymentStatus.UNPAID, PaymentStatus.EXPIRED])(
      'should handle late success IPN on CANCELLED/%s -> CANCELLED/REFUND_PENDING, log ERROR, and return RspCode 00 (BR-022 #16)',
      async (initialPaymentStatus) => {
        const order = createTestOrder({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: initialPaymentStatus,
        });
        lockedOrderFindOne.mockResolvedValueOnce(order);

        const query = signVnpayQuery({
          vnp_TxnRef: order.vnpTxnRef as string,
          vnp_Amount: '25000000',
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
          vnp_TransactionNo: '99887766',
          vnp_PayDate: '20261219110000',
        });

        const result = await service.handleVnpayIpn(query);

        expect(result).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);
        expect(orderUpdateBuilder.set).toHaveBeenCalledWith({
          orderStatus: OrderStatus.CANCELLED,
          paymentStatus: PaymentStatus.REFUND_PENDING,
          vnpTransactionNo: '99887766',
          vnpPayDate: '20261219110000',
        });
        expect(productUpdateBuilder.execute).not.toHaveBeenCalled();
        expect(loggerErrorSpy).toHaveBeenCalledWith(expect.stringContaining('REFUND_PENDING'));
      },
    );

    it.each([
      { orderStatus: OrderStatus.PENDING, paymentStatus: PaymentStatus.PAID },
      { orderStatus: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.FAILED },
      { orderStatus: OrderStatus.CANCELLED, paymentStatus: PaymentStatus.REFUND_PENDING },
    ])(
      'should return RspCode 02 idempotently when order is already in $orderStatus/$paymentStatus (BR-023 step 5, IT-04)',
      async ({ orderStatus, paymentStatus }) => {
        const order = createTestOrder({ orderStatus, paymentStatus });
        lockedOrderFindOne.mockResolvedValueOnce(order);

        const query = signVnpayQuery({
          vnp_TxnRef: order.vnpTxnRef as string,
          vnp_Amount: '25000000',
          vnp_ResponseCode: '00',
          vnp_TransactionStatus: '00',
        });

        const result = await service.handleVnpayIpn(query);

        expect(result).toEqual(VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED);
        expect(orderUpdateBuilder.execute).not.toHaveBeenCalled();
      },
    );

    it('should return RspCode 02 without restoring stock when atomic UPDATE affected !== 1 (race condition)', async () => {
      const order = createTestOrder();
      lockedOrderFindOne.mockResolvedValueOnce(order);
      orderUpdateBuilder.execute.mockResolvedValueOnce({ affected: 0, raw: [], generatedMaps: [] });

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '25000000',
        vnp_ResponseCode: '24',
        vnp_TransactionStatus: '02',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED);
      expect(productUpdateBuilder.execute).not.toHaveBeenCalled();
      expect(loggerErrorSpy).not.toHaveBeenCalled();
    });

    it('should return RspCode 99 and log ERROR when an unexpected exception occurs (BR-023 step 6)', async () => {
      lockedOrderFindOne.mockRejectedValueOnce(new Error('DB connection lost'));

      const query = signVnpayQuery({
        vnp_TxnRef: 'TXN_20261219_001',
        vnp_Amount: '25000000',
        vnp_ResponseCode: '00',
        vnp_TransactionStatus: '00',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.UNKNOWN_ERROR);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        'Unexpected error while processing VNPay IPN',
        expect.any(String),
      );
    });

    it('nên hoàn 100% order.usedPoints về users.green_points khi VNPay IPN báo thất bại (FR-021, BR-007, BR-022 #9)', async () => {
      const order = createTestOrder({
        usedPoints: 40,
        discountAmount: 40_000,
      });
      lockedOrderFindOne.mockResolvedValueOnce(order);

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_Amount: '25000000',
        vnp_ResponseCode: '24',
        vnp_TransactionStatus: '02',
      });

      const result = await service.handleVnpayIpn(query);

      expect(result).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);
      expect(productUpdateBuilder.execute).toHaveBeenCalledTimes(2);
      expect(userUpdateBuilder.execute).toHaveBeenCalledTimes(1);
      const setPayload = userUpdateBuilder.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" + :points');
      expect(userUpdateBuilder.where).toHaveBeenCalledWith('id = :userId', {
        userId: order.userId,
      });
      expect(userUpdateBuilder.setParameter).toHaveBeenCalledWith('points', 40);
      expect(userUpdateBuilder.execute.mock.invocationCallOrder[0]).toBeLessThan(
        productUpdateBuilder.execute.mock.invocationCallOrder[0],
      );
    });
  });

  describe('handleVnpayReturn', () => {
    it('should verify signature and return { orderId, vnpResponseCode, orderStatus, paymentStatus } without modifying DB (FR-022, BR-024)', async () => {
      const order = createTestOrder({
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
      });
      orderFindOne.mockResolvedValueOnce(order);

      const query = signVnpayQuery({
        vnp_TxnRef: order.vnpTxnRef as string,
        vnp_ResponseCode: '00',
      });

      const result = await service.handleVnpayReturn(query);

      expect(result).toEqual({
        orderId: order.id,
        vnpResponseCode: '00',
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
      });
      expect(transaction).not.toHaveBeenCalled();
    });

    it('should throw 400 VALIDATION_ERROR when signature is invalid (BR-024)', async () => {
      const error = await expectAppError(
        () =>
          service.handleVnpayReturn({
            vnp_TxnRef: 'TXN_001',
            vnp_ResponseCode: '00',
            vnp_SecureHash: 'tampered',
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      expect(error.details).toEqual([{ field: 'vnp_SecureHash', message: 'Chữ ký không hợp lệ' }]);
      expect(orderFindOne).not.toHaveBeenCalled();
    });

    it('should throw 404 NOT_FOUND when vnp_TxnRef is missing or order is not found', async () => {
      const missingRefQuery = signVnpayQuery({ vnp_ResponseCode: '00' });
      await expectAppError(
        () => service.handleVnpayReturn(missingRefQuery),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );

      orderFindOne.mockResolvedValueOnce(null);
      const unknownRefQuery = signVnpayQuery({
        vnp_TxnRef: 'TXN_MISSING',
        vnp_ResponseCode: '00',
      });
      await expectAppError(
        () => service.handleVnpayReturn(unknownRefQuery),
        HttpStatus.NOT_FOUND,
        ERROR_CODES.NOT_FOUND,
      );
    });
  });

  describe('PaymentsController & Bypass Envelope/Filter', () => {
    it('should mark controller @Public() and vnpayIpn with @BypassEnvelope() & @HttpCode(200)', () => {
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, PaymentsController)).toBe(true);

      const ipnDescriptor = Object.getOwnPropertyDescriptor(
        PaymentsController.prototype,
        'vnpayIpn',
      );
      const ipnHandler = ipnDescriptor?.value as object;
      expect(Reflect.getMetadata(BYPASS_ENVELOPE_KEY, ipnHandler)).toBe(true);
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, ipnHandler)).toBe(HttpStatus.OK);

      const returnDescriptor = Object.getOwnPropertyDescriptor(
        PaymentsController.prototype,
        'vnpayReturn',
      );
      const returnHandler = returnDescriptor?.value as object;
      expect(Reflect.getMetadata(BYPASS_ENVELOPE_KEY, returnHandler)).toBeUndefined();
    });

    it('should delegate vnpayReturn and vnpayIpn queries to PaymentsService', async () => {
      const handleVnpayReturn = jest.fn().mockResolvedValue({
        orderId: 'order-1',
        vnpResponseCode: '00',
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
      });
      const handleVnpayIpn = jest.fn().mockResolvedValue(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const controller = new PaymentsController({
        handleVnpayReturn,
        handleVnpayIpn,
      } as unknown as PaymentsService);

      const returnQuery: VnpayRawQuery = { vnp_TxnRef: 'TXN_1', vnp_SecureHash: 'abc' };
      const ipnQuery: VnpayRawQuery = { vnp_TxnRef: 'TXN_1', vnp_SecureHash: 'def' };

      await expect(controller.vnpayReturn(returnQuery)).resolves.toEqual({
        orderId: 'order-1',
        vnpResponseCode: '00',
        orderStatus: OrderStatus.PENDING,
        paymentStatus: PaymentStatus.PAID,
      });
      expect(handleVnpayReturn).toHaveBeenCalledWith(returnQuery);

      await expect(controller.vnpayIpn(ipnQuery)).resolves.toEqual(
        VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS,
      );
      expect(handleVnpayIpn).toHaveBeenCalledWith(ipnQuery);
    });

    it('should bypass TransformResponseInterceptor and AllExceptionsFilter for vnpay-ipn', async () => {
      const interceptor = new TransformResponseInterceptor(new Reflector());
      const ipnHandler = Object.getOwnPropertyDescriptor(PaymentsController.prototype, 'vnpayIpn')
        ?.value as () => unknown;

      const context = {
        getHandler: () => ipnHandler,
        getClass: () => PaymentsController,
        switchToHttp: () => ({
          getRequest: () => ({ path: '/api/v1/payments/vnpay-ipn' }),
          getResponse: () => ({ statusCode: 200 }),
        }),
      } as unknown as ExecutionContext;

      const next: CallHandler = {
        handle: () => of(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS),
      };

      const intercepted = await lastValueFrom(interceptor.intercept(context, next));
      expect(intercepted).toEqual(VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS);

      const filter = new AllExceptionsFilter();
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const filterHost = {
        switchToHttp: () => ({
          getRequest: () => ({ path: '/api/v1/payments/vnpay-ipn' }),
          getResponse: () => ({ status }),
        }),
      } as unknown as ExecutionContext;

      filter.catch(new Error('Unexpected filter crash'), filterHost);
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith(VNPAY_IPN_RESPONSES.UNKNOWN_ERROR);
    });
  });
});
