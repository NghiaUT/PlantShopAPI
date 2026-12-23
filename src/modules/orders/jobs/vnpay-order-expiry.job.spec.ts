import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { type DataSource, type EntityManager, type Repository } from 'typeorm';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../common/enums/database.enums';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';
import {
  SYSTEM_CANCEL_REASONS,
  VNPAY_CANCEL_GRACE_MINUTES,
  VNPAY_EXPIRY_BATCH_SIZE,
} from '../orders.constants';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from '../services/order-state-transition.guard';
import { VnpayOrderExpiryJob } from './vnpay-order-expiry.job';

interface SelectQueryBuilderMock {
  leftJoinAndSelect: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  orderBy: jest.Mock;
  take: jest.Mock;
  getMany: jest.Mock;
}

interface UpdateQueryBuilderMock {
  update: jest.Mock;
  set: jest.Mock;
  where: jest.Mock;
  andWhere: jest.Mock;
  setParameter: jest.Mock;
  execute: jest.Mock;
}

function createOrderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    id: 'item-1',
    orderId: 'order-1',
    productId: 'product-a',
    quantity: 2,
    ...overrides,
  } as unknown as OrderItem;
}

function createExpiredOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-1',
    paymentMethod: PaymentMethod.VNPAY,
    orderStatus: OrderStatus.PENDING,
    paymentStatus: PaymentStatus.UNPAID,
    paymentExpiresAt: new Date('2026-01-01T00:00:00.000Z'),
    items: [createOrderItem()],
    ...overrides,
  } as unknown as Order;
}

function createJobHarness() {
  const selectQb: SelectQueryBuilderMock = {
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
  };

  const createOrderQueryBuilder = jest.fn().mockReturnValue(selectQb);
  const orderRepository = {
    createQueryBuilder: createOrderQueryBuilder,
  } as unknown as Repository<Order>;

  const orderUpdateQb: UpdateQueryBuilderMock = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const productUpdateQb: UpdateQueryBuilderMock = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const productRepo = {
    createQueryBuilder: jest.fn().mockReturnValue(productUpdateQb),
  };

  const userUpdateQb: UpdateQueryBuilderMock = {
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    setParameter: jest.fn().mockReturnThis(),
    execute: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  const userRepo = {
    createQueryBuilder: jest.fn().mockReturnValue(userUpdateQb),
  };

  const getRepository = jest.fn((entity: unknown) => {
    if (entity === User) return userRepo;
    return productRepo;
  });
  const mockManager = {
    createQueryBuilder: jest.fn().mockReturnValue(orderUpdateQb),
    getRepository,
  } as unknown as EntityManager;

  const transaction = jest.fn(async <T>(cb: (manager: EntityManager) => Promise<T>): Promise<T> =>
    cb(mockManager),
  );

  const dataSource = {
    transaction,
  } as unknown as DataSource;

  const guard = new OrderStateTransitionGuard();
  const resolveTransitionSpy = jest.spyOn(guard, 'resolveTransition');

  const job = new VnpayOrderExpiryJob(orderRepository, dataSource, guard);

  return {
    job,
    guard,
    resolveTransitionSpy,
    selectQb,
    createOrderQueryBuilder,
    orderRepository,
    orderUpdateQb,
    productUpdateQb,
    productRepo,
    userUpdateQb,
    userRepo,
    getRepository,
    mockManager,
    dataSource,
    transaction,
  };
}

describe('VnpayOrderExpiryJob (T-208)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('Cron metadata', () => {
    it('should register @Cron("*/5 * * * *") on handleExpiredOrders (FR-023)', () => {
      const descriptor = Object.getOwnPropertyDescriptor(
        VnpayOrderExpiryJob.prototype,
        'handleExpiredOrders',
      );
      const cronOptions = Reflect.getMetadata(
        'SCHEDULE_CRON_OPTIONS',
        descriptor?.value as object,
      ) as { cronTime: string } | undefined;

      expect(cronOptions).toEqual(expect.objectContaining({ cronTime: '*/5 * * * *' }));
    });
  });

  describe('handleExpiredOrders', () => {
    it('should query VNPAY PENDING/UNPAID orders past paymentExpiresAt + 5 minutes grace period (FR-023, BR-018)', async () => {
      const { job, selectQb, createOrderQueryBuilder } = createJobHarness();

      await job.handleExpiredOrders();

      expect(createOrderQueryBuilder).toHaveBeenCalledWith('order');
      expect(selectQb.leftJoinAndSelect).toHaveBeenCalledWith('order.items', 'items');
      expect(selectQb.where).toHaveBeenCalledWith('order.payment_method = :paymentMethod', {
        paymentMethod: PaymentMethod.VNPAY,
      });
      expect(selectQb.andWhere).toHaveBeenCalledWith('order.order_status = :orderStatus', {
        orderStatus: OrderStatus.PENDING,
      });
      expect(selectQb.andWhere).toHaveBeenCalledWith('order.payment_status = :paymentStatus', {
        paymentStatus: PaymentStatus.UNPAID,
      });
      expect(selectQb.andWhere).toHaveBeenCalledWith(
        `order.payment_expires_at < NOW() - INTERVAL '${VNPAY_CANCEL_GRACE_MINUTES} minutes'`,
      );
      expect(selectQb.orderBy).toHaveBeenCalledWith('order.paymentExpiresAt', 'ASC');
      expect(selectQb.take).toHaveBeenCalledWith(VNPAY_EXPIRY_BATCH_SIZE);
      expect(selectQb.getMany).toHaveBeenCalledTimes(1);
    });

    it('should skip overlapping tick while previous scan is still running and reset lock afterwards', async () => {
      const { job, selectQb, createOrderQueryBuilder } = createJobHarness();
      const warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      jest.spyOn(Logger.prototype, 'debug').mockImplementation();

      let releaseFirstQuery!: (orders: Order[]) => void;
      selectQb.getMany.mockImplementationOnce(
        () =>
          new Promise<Order[]>((resolve) => {
            releaseFirstQuery = resolve;
          }),
      );

      const firstRun = job.handleExpiredOrders();
      await job.handleExpiredOrders();

      expect(warnSpy).toHaveBeenCalledWith(
        '[VNPay Expiry] Previous scan is still running; skipping tick',
      );
      expect(createOrderQueryBuilder).toHaveBeenCalledTimes(1);

      releaseFirstQuery([]);
      await firstRun;

      await job.handleExpiredOrders();
      expect(createOrderQueryBuilder).toHaveBeenCalledTimes(2);
    });

    it('should return early without opening transactions when no expired orders exist', async () => {
      const { job, selectQb, transaction } = createJobHarness();
      const debugSpy = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
      selectQb.getMany.mockResolvedValueOnce([]);

      await job.handleExpiredOrders();

      expect(transaction).not.toHaveBeenCalled();
      expect(debugSpy).toHaveBeenCalledWith('[VNPay Expiry] No expired VNPay orders found');
    });

    it('should atomically transition expired order to CANCELLED/EXPIRED with SYSTEM/PAYMENT_EXPIRED and restore stock sorted by productId ASC (BR-022 #10)', async () => {
      const {
        job,
        selectQb,
        resolveTransitionSpy,
        transaction,
        orderUpdateQb,
        getRepository,
        productRepo,
        productUpdateQb,
      } = createJobHarness();
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      const itemZ = createOrderItem({ id: 'item-z', productId: 'product-z', quantity: 3 });
      const itemA = createOrderItem({ id: 'item-a', productId: 'product-a', quantity: 1 });
      const expiredOrder = createExpiredOrder({
        id: 'order-100',
        items: [itemZ, itemA],
      });
      selectQb.getMany.mockResolvedValueOnce([expiredOrder]);

      await job.handleExpiredOrders();

      expect(resolveTransitionSpy).toHaveBeenCalledWith({
        paymentMethod: PaymentMethod.VNPAY,
        currentOrderStatus: OrderStatus.PENDING,
        currentPaymentStatus: PaymentStatus.UNPAID,
        actor: OrderTransitionActor.SYSTEM_CRON,
        action: OrderTransitionAction.EXPIRE_PAYMENT,
        isPaymentExpired: true,
      });
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(orderUpdateQb.update).toHaveBeenCalledWith(Order);
      expect(orderUpdateQb.set).toHaveBeenCalledWith({
        orderStatus: OrderStatus.CANCELLED,
        paymentStatus: PaymentStatus.EXPIRED,
        cancelledBy: CancelledBy.SYSTEM,
        cancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_EXPIRED,
      });
      expect(orderUpdateQb.where).toHaveBeenCalledWith('"id" = :orderId', {
        orderId: 'order-100',
      });
      expect(orderUpdateQb.andWhere).toHaveBeenCalledWith('order_status = :guardOrderStatus', {
        guardOrderStatus: OrderStatus.PENDING,
      });
      expect(orderUpdateQb.andWhere).toHaveBeenCalledWith('payment_status = :guardPaymentStatus', {
        guardPaymentStatus: PaymentStatus.UNPAID,
      });
      expect(orderUpdateQb.andWhere).toHaveBeenCalledWith(
        `payment_expires_at < NOW() - INTERVAL '${VNPAY_CANCEL_GRACE_MINUTES} minutes'`,
      );

      expect(getRepository).toHaveBeenCalledWith(Product);
      expect(productRepo.createQueryBuilder).toHaveBeenCalledTimes(2);
      expect(productUpdateQb.where).toHaveBeenNthCalledWith(1, 'id = :id', { id: 'product-a' });
      expect(productUpdateQb.setParameter).toHaveBeenNthCalledWith(1, 'qty', 1);
      expect(productUpdateQb.where).toHaveBeenNthCalledWith(2, 'id = :id', { id: 'product-z' });
      expect(productUpdateQb.setParameter).toHaveBeenNthCalledWith(2, 'qty', 3);
      expect(logSpy).toHaveBeenCalledWith('[VNPay Expiry] Cancelled 1/1 expired VNPay orders');
    });

    it('should NOT emit product.restocked event when restoring stock on expiry cancellation (BR-017)', async () => {
      const { job, selectQb } = createJobHarness();
      jest.spyOn(Logger.prototype, 'log').mockImplementation();

      const paramTypes = Reflect.getMetadata('design:paramtypes', VnpayOrderExpiryJob) as
        unknown[] | undefined;
      expect(paramTypes).toHaveLength(3);
      expect(paramTypes?.some((dep) => String(dep).includes('EventEmitter'))).toBe(false);

      selectQb.getMany.mockResolvedValueOnce([createExpiredOrder()]);
      await expect(job.handleExpiredOrders()).resolves.toBeUndefined();
    });

    it('should skip stock restoration when atomic UPDATE affected !== 1 (concurrent IPN already updated order)', async () => {
      const { job, selectQb, orderUpdateQb, getRepository } = createJobHarness();
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      selectQb.getMany.mockResolvedValueOnce([createExpiredOrder({ id: 'order-race' })]);
      orderUpdateQb.execute.mockResolvedValueOnce({ affected: 0 });

      await job.handleExpiredOrders();

      expect(getRepository).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('[VNPay Expiry] Cancelled 0/1 expired VNPay orders');
    });

    it('should skip transaction when OrderStateTransitionGuard returns null', async () => {
      const { job, selectQb, resolveTransitionSpy, transaction } = createJobHarness();
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      selectQb.getMany.mockResolvedValueOnce([createExpiredOrder({ id: 'order-invalid' })]);
      resolveTransitionSpy.mockReturnValueOnce(null);

      await job.handleExpiredOrders();

      expect(transaction).not.toHaveBeenCalled();
      expect(logSpy).toHaveBeenCalledWith('[VNPay Expiry] Cancelled 0/1 expired VNPay orders');
    });

    it('should catch and log ERROR fail-safe when querying expired orders fails without crashing cron', async () => {
      const { job, selectQb, transaction } = createJobHarness();
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      selectQb.getMany.mockRejectedValueOnce(new Error('DB connection lost'));

      await expect(job.handleExpiredOrders()).resolves.toBeUndefined();

      expect(transaction).not.toHaveBeenCalled();
      expect(errorSpy).toHaveBeenCalledWith(
        '[VNPay Expiry] Failed to scan expired VNPay orders',
        expect.stringContaining('DB connection lost'),
      );
    });

    it('should catch and log ERROR fail-safe when processing one order fails and continue remaining orders', async () => {
      const { job, selectQb, productUpdateQb } = createJobHarness();
      const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
      const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation();

      const failingOrder = createExpiredOrder({
        id: 'order-fail',
        items: [createOrderItem({ productId: 'missing-product', quantity: 1 })],
      });
      const succeedingOrder = createExpiredOrder({
        id: 'order-ok',
        items: [createOrderItem({ productId: 'valid-product', quantity: 2 })],
      });

      selectQb.getMany.mockResolvedValueOnce([failingOrder, succeedingOrder]);
      productUpdateQb.execute
        .mockResolvedValueOnce({ affected: 0 }) // Triggers AppException NOT_FOUND inside restoreStockProduct
        .mockResolvedValueOnce({ affected: 1 });

      await expect(job.handleExpiredOrders()).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenCalledWith(
        '[VNPay Expiry] Failed to cancel expired order order-fail',
        expect.stringContaining('Không tìm thấy sản phẩm #missing-product'),
      );
      expect(logSpy).toHaveBeenCalledWith('[VNPay Expiry] Cancelled 1/2 expired VNPay orders');
    });

    it('nên hoàn 100% order.usedPoints về users.green_points khi Cron hủy đơn VNPay quá hạn (FR-023, BR-007, BR-022 #10)', async () => {
      const { job, selectQb, productUpdateQb, userUpdateQb } = createJobHarness();
      const expiredOrder = createExpiredOrder({
        userId: 'user-cron-1',
        usedPoints: 35,
      });
      selectQb.getMany.mockResolvedValueOnce([expiredOrder]);

      await job.handleExpiredOrders();

      expect(productUpdateQb.execute).toHaveBeenCalledTimes(1);
      expect(userUpdateQb.execute).toHaveBeenCalledTimes(1);
      const setPayload = userUpdateQb.set.mock.calls[0] as [{ greenPoints: () => string }];
      expect(setPayload[0].greenPoints()).toBe('"green_points" + :points');
      expect(userUpdateQb.where).toHaveBeenCalledWith('id = :userId', { userId: 'user-cron-1' });
      expect(userUpdateQb.setParameter).toHaveBeenCalledWith('points', 35);
      expect(userUpdateQb.execute.mock.invocationCallOrder[0]).toBeLessThan(
        productUpdateQb.execute.mock.invocationCallOrder[0],
      );
    });
  });
});
