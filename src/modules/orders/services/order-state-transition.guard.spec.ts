import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode } from '../../../common/constants/error-codes';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../common/enums/database.enums';
import { AppException } from '../../../common/exceptions/app.exception';
import { SYSTEM_CANCEL_REASONS } from '../orders.constants';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
  type OrderTransitionInput,
  type OrderTransitionResult,
  type OrderTransitionSideEffects,
  type OrderTransitionWhereGuard,
} from './order-state-transition.guard';

function expectedEffects(
  overrides: Partial<OrderTransitionSideEffects> = {},
): OrderTransitionSideEffects {
  return {
    deductStock: false,
    deductUsedPoints: false,
    createVnpayPayment: false,
    restoreStock: false,
    refundUsedPoints: false,
    awardEarnedPoints: false,
    saveVnpayTransaction: false,
    logLateIpnError: false,
    requiresCancelReason: false,
    cancelledBy: null,
    systemCancelReason: null,
    ...overrides,
  };
}

function expectedWhereGuard(
  orderStatus: OrderStatus | null,
  paymentStatus: PaymentStatus | null,
  overrides: Partial<OrderTransitionWhereGuard> = {},
): OrderTransitionWhereGuard {
  return {
    orderStatus,
    paymentStatus,
    requirePointsNotAwarded: false,
    requirePaymentGraceExpired: false,
    ...overrides,
  };
}

function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: ErrorCode,
): AppException {
  let caught: unknown;
  try {
    fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

describe('OrderStateTransitionGuard (T-113, BR-022)', () => {
  const guard = new OrderStateTransitionGuard();

  describe('18 chuyển đổi hợp lệ theo bảng State Machine (test-plan.md §2.3, BR-022)', () => {
    const validCases: Array<{
      name: string;
      input: OrderTransitionInput;
      expected: OrderTransitionResult;
    }> = [
      // --- COD (#1..#6) ---
      {
        name: '#1 COD: CUSTOMER CREATE (null, null) -> (PENDING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CREATE,
          currentOrderStatus: null,
          currentPaymentStatus: null,
        },
        expected: {
          ruleNumber: 1,
          nextOrderStatus: OrderStatus.PENDING,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(null, null),
          effects: expectedEffects({ deductStock: true, deductUsedPoints: true }),
        },
      },
      {
        name: '#2 COD: ADMIN CONFIRM (PENDING, UNPAID) -> (CONFIRMED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 2,
          nextOrderStatus: OrderStatus.CONFIRMED,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects(),
        },
      },
      {
        name: '#3 COD: ADMIN SHIP (CONFIRMED, UNPAID) -> (SHIPPING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 3,
          nextOrderStatus: OrderStatus.SHIPPING,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(OrderStatus.CONFIRMED, PaymentStatus.UNPAID),
          effects: expectedEffects(),
        },
      },
      {
        name: '#4 COD: ADMIN DELIVER (SHIPPING, UNPAID, isPointsAwarded=false) -> (DELIVERED, PAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPointsAwarded: false,
        },
        expected: {
          ruleNumber: 4,
          nextOrderStatus: OrderStatus.DELIVERED,
          nextPaymentStatus: PaymentStatus.PAID,
          whereGuard: expectedWhereGuard(OrderStatus.SHIPPING, PaymentStatus.UNPAID, {
            requirePointsNotAwarded: true,
          }),
          effects: expectedEffects({ awardEarnedPoints: true }),
        },
      },
      {
        name: '#5 COD: CUSTOMER CANCEL (PENDING, UNPAID) -> (CANCELLED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 5,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            cancelledBy: CancelledBy.CUSTOMER,
          }),
        },
      },
      ...[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPING].map((status) => ({
        name: `#6 COD: ADMIN CANCEL (${status}, UNPAID) -> (CANCELLED, UNPAID)`,
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: status,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 6,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(status, PaymentStatus.UNPAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            requiresCancelReason: true,
            cancelledBy: CancelledBy.ADMIN,
          }),
        },
      })),

      // --- VNPAY (#7..#18) ---
      {
        name: '#7 VNPAY: CUSTOMER CREATE (null, null) -> (PENDING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CREATE,
          currentOrderStatus: null,
          currentPaymentStatus: null,
        },
        expected: {
          ruleNumber: 7,
          nextOrderStatus: OrderStatus.PENDING,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(null, null),
          effects: expectedEffects({
            deductStock: true,
            deductUsedPoints: true,
            createVnpayPayment: true,
          }),
        },
      },
      {
        name: '#8 VNPAY: SYSTEM_IPN IPN_PAYMENT_SUCCESS (PENDING, UNPAID) -> (PENDING, PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 8,
          nextOrderStatus: OrderStatus.PENDING,
          nextPaymentStatus: PaymentStatus.PAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects({ saveVnpayTransaction: true }),
        },
      },
      {
        name: '#9 VNPAY: SYSTEM_IPN IPN_PAYMENT_FAILED (PENDING, UNPAID) -> (CANCELLED, FAILED)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_FAILED,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 9,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.FAILED,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            cancelledBy: CancelledBy.SYSTEM,
            systemCancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_FAILED,
          }),
        },
      },
      {
        name: '#10 VNPAY: SYSTEM_CRON EXPIRE_PAYMENT (PENDING, UNPAID, isPaymentExpired=true) -> (CANCELLED, EXPIRED)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPaymentExpired: true,
        },
        expected: {
          ruleNumber: 10,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.EXPIRED,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID, {
            requirePaymentGraceExpired: true,
          }),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            cancelledBy: CancelledBy.SYSTEM,
            systemCancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_EXPIRED,
          }),
        },
      },
      {
        name: '#11 VNPAY: CUSTOMER CANCEL (PENDING, UNPAID) -> (CANCELLED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 11,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            cancelledBy: CancelledBy.CUSTOMER,
          }),
        },
      },
      {
        name: '#12 VNPAY: ADMIN CANCEL (PENDING, UNPAID) -> (CANCELLED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
        expected: {
          ruleNumber: 12,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.UNPAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.UNPAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            requiresCancelReason: true,
            cancelledBy: CancelledBy.ADMIN,
          }),
        },
      },
      {
        name: '#13 VNPAY: ADMIN CONFIRM (PENDING, PAID) -> (CONFIRMED, PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.PAID,
        },
        expected: {
          ruleNumber: 13,
          nextOrderStatus: OrderStatus.CONFIRMED,
          nextPaymentStatus: PaymentStatus.PAID,
          whereGuard: expectedWhereGuard(OrderStatus.PENDING, PaymentStatus.PAID),
          effects: expectedEffects(),
        },
      },
      {
        name: '#14 VNPAY: ADMIN SHIP (CONFIRMED, PAID) -> (SHIPPING, PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
        expected: {
          ruleNumber: 14,
          nextOrderStatus: OrderStatus.SHIPPING,
          nextPaymentStatus: PaymentStatus.PAID,
          whereGuard: expectedWhereGuard(OrderStatus.CONFIRMED, PaymentStatus.PAID),
          effects: expectedEffects(),
        },
      },
      ...[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPING].map((status) => ({
        name: `#15 VNPAY: ADMIN CANCEL (${status}, PAID) -> (CANCELLED, REFUND_PENDING)`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: status,
          currentPaymentStatus: PaymentStatus.PAID,
        },
        expected: {
          ruleNumber: 15,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.REFUND_PENDING,
          whereGuard: expectedWhereGuard(status, PaymentStatus.PAID),
          effects: expectedEffects({
            restoreStock: true,
            refundUsedPoints: true,
            requiresCancelReason: true,
            cancelledBy: CancelledBy.ADMIN,
          }),
        },
      })),
      ...[PaymentStatus.UNPAID, PaymentStatus.EXPIRED].map((paymentStatus) => ({
        name: `#16 VNPAY: SYSTEM_IPN IPN_PAYMENT_SUCCESS (CANCELLED, ${paymentStatus}) -> (CANCELLED, REFUND_PENDING)`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: paymentStatus,
        },
        expected: {
          ruleNumber: 16,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.REFUND_PENDING,
          whereGuard: expectedWhereGuard(OrderStatus.CANCELLED, paymentStatus),
          effects: expectedEffects({
            saveVnpayTransaction: true,
            logLateIpnError: true,
          }),
        },
      })),
      {
        name: '#17 VNPAY: ADMIN CONFIRM_REFUND (CANCELLED, REFUND_PENDING) -> (CANCELLED, REFUNDED)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM_REFUND,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.REFUND_PENDING,
        },
        expected: {
          ruleNumber: 17,
          nextOrderStatus: OrderStatus.CANCELLED,
          nextPaymentStatus: PaymentStatus.REFUNDED,
          whereGuard: expectedWhereGuard(OrderStatus.CANCELLED, PaymentStatus.REFUND_PENDING),
          effects: expectedEffects(),
        },
      },
      {
        name: '#18 VNPAY: ADMIN DELIVER (SHIPPING, PAID, isPointsAwarded=false) -> (DELIVERED, PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.PAID,
          isPointsAwarded: false,
        },
        expected: {
          ruleNumber: 18,
          nextOrderStatus: OrderStatus.DELIVERED,
          nextPaymentStatus: PaymentStatus.PAID,
          whereGuard: expectedWhereGuard(OrderStatus.SHIPPING, PaymentStatus.PAID, {
            requirePointsNotAwarded: true,
          }),
          effects: expectedEffects({ awardEarnedPoints: true }),
        },
      },
    ];

    it.each(validCases)('$name', ({ input, expected }) => {
      expect(guard.resolveTransition(input)).toEqual(expected);
      expect(guard.assertTransition(input)).toEqual(expected);
    });

    it('nên mặc định isPointsAwarded = false (#4, #18), isPaymentExpired = true (#10) và clone kết quả tránh đột biến', () => {
      const codDeliver = guard.resolveTransition({
        paymentMethod: PaymentMethod.COD,
        actor: OrderTransitionActor.ADMIN,
        action: OrderTransitionAction.DELIVER,
        currentOrderStatus: OrderStatus.SHIPPING,
        currentPaymentStatus: PaymentStatus.UNPAID,
      });
      expect(codDeliver?.ruleNumber).toBe(4);

      const vnpayDeliver = guard.resolveTransition({
        paymentMethod: PaymentMethod.VNPAY,
        actor: OrderTransitionActor.ADMIN,
        action: OrderTransitionAction.DELIVER,
        currentOrderStatus: OrderStatus.SHIPPING,
        currentPaymentStatus: PaymentStatus.PAID,
      });
      expect(vnpayDeliver?.ruleNumber).toBe(18);

      const expire = guard.resolveTransition({
        paymentMethod: PaymentMethod.VNPAY,
        actor: OrderTransitionActor.SYSTEM_CRON,
        action: OrderTransitionAction.EXPIRE_PAYMENT,
        currentOrderStatus: OrderStatus.PENDING,
        currentPaymentStatus: PaymentStatus.UNPAID,
      });
      expect(expire?.ruleNumber).toBe(10);

      // Mutation test: altering returned objects must not corrupt internal rule map
      if (codDeliver) {
        codDeliver.effects.awardEarnedPoints = false;
        codDeliver.whereGuard.requirePointsNotAwarded = false;
      }
      const codDeliverAgain = guard.resolveTransition({
        paymentMethod: PaymentMethod.COD,
        actor: OrderTransitionActor.ADMIN,
        action: OrderTransitionAction.DELIVER,
        currentOrderStatus: OrderStatus.SHIPPING,
        currentPaymentStatus: PaymentStatus.UNPAID,
      });
      expect(codDeliverAgain?.effects.awardEarnedPoints).toBe(true);
      expect(codDeliverAgain?.whereGuard.requirePointsNotAwarded).toBe(true);
    });
  });

  describe('Chuyển đổi bất hợp lệ (resolveTransition -> null, assertTransition -> 409 INVALID_ORDER_TRANSITION)', () => {
    const invalidCases: Array<{ name: string; input: OrderTransitionInput }> = [
      // Customer cancels COD beyond PENDING
      ...[
        { order: OrderStatus.CONFIRMED, payment: PaymentStatus.UNPAID },
        { order: OrderStatus.SHIPPING, payment: PaymentStatus.UNPAID },
        { order: OrderStatus.DELIVERED, payment: PaymentStatus.PAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.UNPAID },
      ].map(({ order, payment }) => ({
        name: `COD: CUSTOMER hủy đơn (${order}, ${payment})`,
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: order,
          currentPaymentStatus: payment,
        },
      })),

      // Customer cancels VNPAY already PAID or terminal
      ...[
        { order: OrderStatus.PENDING, payment: PaymentStatus.PAID },
        { order: OrderStatus.CONFIRMED, payment: PaymentStatus.PAID },
        { order: OrderStatus.SHIPPING, payment: PaymentStatus.PAID },
        { order: OrderStatus.DELIVERED, payment: PaymentStatus.PAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.UNPAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.EXPIRED },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.FAILED },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.REFUND_PENDING },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.REFUNDED },
      ].map(({ order, payment }) => ({
        name: `VNPAY: CUSTOMER hủy đơn (${order}, ${payment})`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: order,
          currentPaymentStatus: payment,
        },
      })),

      // Admin confirms/ships VNPAY unpaid/failed/expired
      ...[PaymentStatus.UNPAID, PaymentStatus.FAILED, PaymentStatus.EXPIRED].map((payment) => ({
        name: `VNPAY: ADMIN CONFIRM khi paymentStatus = ${payment}`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: payment,
        },
      })),
      {
        name: 'VNPAY: ADMIN SHIP khi (CONFIRMED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },

      // Stage skipping (COD & VNPAY)
      {
        name: 'COD: ADMIN nhảy cóc PENDING -> SHIP',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: ADMIN nhảy cóc PENDING -> DELIVER',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: ADMIN nhảy cóc CONFIRMED -> DELIVER',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'VNPAY: ADMIN nhảy cóc PENDING -> SHIP (PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'VNPAY: ADMIN nhảy cóc CONFIRMED -> DELIVER (PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },

      // Stage reverting / self-transition
      {
        name: 'COD: ADMIN CONFIRM khi đã CONFIRMED',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: ADMIN lùi SHIPPING -> CONFIRM',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: ADMIN SHIP khi đã SHIPPING',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      ...[
        OrderTransitionAction.CONFIRM,
        OrderTransitionAction.SHIP,
        OrderTransitionAction.DELIVER,
      ].map((action) => ({
        name: `COD: ADMIN ${action} khi đã DELIVERED`,
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action,
          currentOrderStatus: OrderStatus.DELIVERED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      })),

      // Admin cancels terminal states or VNPAY unpaid beyond PENDING
      {
        name: 'COD: ADMIN CANCEL khi đã DELIVERED',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.DELIVERED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'COD: ADMIN CANCEL khi đã CANCELLED',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'VNPAY: ADMIN CANCEL khi đã DELIVERED',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.DELIVERED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'VNPAY: ADMIN CANCEL khi đã CANCELLED (REFUND_PENDING)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.REFUND_PENDING,
        },
      },
      {
        name: 'VNPAY: ADMIN CANCEL khi (CONFIRMED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'VNPAY: ADMIN CANCEL khi (SHIPPING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },

      // CONFIRM_REFUND invalid cases
      {
        name: 'COD: ADMIN CONFIRM_REFUND khi (CANCELLED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM_REFUND,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: ADMIN CONFIRM_REFUND khi (CANCELLED, REFUND_PENDING)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM_REFUND,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.REFUND_PENDING,
        },
      },
      ...[
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.UNPAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.EXPIRED },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.FAILED },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.REFUNDED },
        { order: OrderStatus.PENDING, payment: PaymentStatus.PAID },
      ].map(({ order, payment }) => ({
        name: `VNPAY: ADMIN CONFIRM_REFUND khi (${order}, ${payment})`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM_REFUND,
          currentOrderStatus: order,
          currentPaymentStatus: payment,
        },
      })),

      // DELIVER with isPointsAwarded = true
      {
        name: 'COD: ADMIN DELIVER khi isPointsAwarded = true (chặn cộng điểm lặp)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPointsAwarded: true,
        },
      },
      {
        name: 'VNPAY: ADMIN DELIVER khi isPointsAwarded = true (chặn cộng điểm lặp)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.PAID,
          isPointsAwarded: true,
        },
      },

      // SYSTEM_CRON EXPIRE_PAYMENT invalid cases
      {
        name: 'COD: SYSTEM_CRON EXPIRE_PAYMENT trên (PENDING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPaymentExpired: true,
        },
      },
      {
        name: 'VNPAY: SYSTEM_CRON EXPIRE_PAYMENT trên (PENDING, PAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.PAID,
          isPaymentExpired: true,
        },
      },
      {
        name: 'VNPAY: SYSTEM_CRON EXPIRE_PAYMENT trên (CANCELLED, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.CANCELLED,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPaymentExpired: true,
        },
      },
      {
        name: 'VNPAY: SYSTEM_CRON EXPIRE_PAYMENT khi isPaymentExpired = false',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
          isPaymentExpired: false,
        },
      },

      // SYSTEM_IPN invalid cases
      {
        name: 'COD: SYSTEM_IPN IPN_PAYMENT_SUCCESS trên (PENDING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'COD: SYSTEM_IPN IPN_PAYMENT_FAILED trên (PENDING, UNPAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_FAILED,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      ...[
        { order: OrderStatus.PENDING, payment: PaymentStatus.PAID },
        { order: OrderStatus.CONFIRMED, payment: PaymentStatus.PAID },
        { order: OrderStatus.DELIVERED, payment: PaymentStatus.PAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.FAILED },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.REFUND_PENDING },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.REFUNDED },
      ].map(({ order, payment }) => ({
        name: `VNPAY: SYSTEM_IPN IPN_PAYMENT_SUCCESS lặp lại khi (${order}, ${payment})`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
          currentOrderStatus: order,
          currentPaymentStatus: payment,
        },
      })),
      ...[
        { order: OrderStatus.PENDING, payment: PaymentStatus.PAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.UNPAID },
        { order: OrderStatus.CANCELLED, payment: PaymentStatus.EXPIRED },
      ].map(({ order, payment }) => ({
        name: `VNPAY: SYSTEM_IPN IPN_PAYMENT_FAILED khi (${order}, ${payment})`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_FAILED,
          currentOrderStatus: order,
          currentPaymentStatus: payment,
        },
      })),

      // Wrong actor for action
      ...[
        OrderTransitionAction.CONFIRM,
        OrderTransitionAction.SHIP,
        OrderTransitionAction.DELIVER,
        OrderTransitionAction.CONFIRM_REFUND,
        OrderTransitionAction.IPN_PAYMENT_SUCCESS,
        OrderTransitionAction.EXPIRE_PAYMENT,
      ].map((action) => ({
        name: `Actor sai quyền: CUSTOMER gọi ${action}`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.CUSTOMER,
          action,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      })),
      ...[
        OrderTransitionAction.CREATE,
        OrderTransitionAction.IPN_PAYMENT_SUCCESS,
        OrderTransitionAction.IPN_PAYMENT_FAILED,
        OrderTransitionAction.EXPIRE_PAYMENT,
      ].map((action) => ({
        name: `Actor sai quyền: ADMIN gọi ${action}`,
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.ADMIN,
          action,
          currentOrderStatus: action === OrderTransitionAction.CREATE ? null : OrderStatus.PENDING,
          currentPaymentStatus:
            action === OrderTransitionAction.CREATE ? null : PaymentStatus.UNPAID,
        },
      })),
      {
        name: 'Actor sai quyền: SYSTEM_IPN gọi EXPIRE_PAYMENT',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.EXPIRE_PAYMENT,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'Actor sai quyền: SYSTEM_IPN gọi CANCEL',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'Actor sai quyền: SYSTEM_CRON gọi IPN_PAYMENT_FAILED',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.IPN_PAYMENT_FAILED,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'Actor sai quyền: SYSTEM_CRON gọi CANCEL',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_CRON,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },

      // Null state mismatches
      {
        name: 'CREATE nhưng currentOrderStatus/currentPaymentStatus khác null',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CREATE,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.UNPAID,
        },
      },
      {
        name: 'CONFIRM nhưng currentOrderStatus/currentPaymentStatus là null',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: null,
          currentPaymentStatus: null,
        },
      },
      {
        name: 'CANCEL nhưng currentOrderStatus/currentPaymentStatus là null',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.CUSTOMER,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: null,
          currentPaymentStatus: null,
        },
      },
      {
        name: 'IPN_PAYMENT_SUCCESS nhưng currentOrderStatus/currentPaymentStatus là null',
        input: {
          paymentMethod: PaymentMethod.VNPAY,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
          currentOrderStatus: null,
          currentPaymentStatus: null,
        },
      },

      // Corrupted COD PAID states
      {
        name: 'COD: ADMIN CONFIRM khi (PENDING, PAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CONFIRM,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'COD: ADMIN SHIP khi (CONFIRMED, PAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.SHIP,
          currentOrderStatus: OrderStatus.CONFIRMED,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'COD: ADMIN DELIVER khi (SHIPPING, PAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.DELIVER,
          currentOrderStatus: OrderStatus.SHIPPING,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
      {
        name: 'COD: ADMIN CANCEL khi (PENDING, PAID)',
        input: {
          paymentMethod: PaymentMethod.COD,
          actor: OrderTransitionActor.ADMIN,
          action: OrderTransitionAction.CANCEL,
          currentOrderStatus: OrderStatus.PENDING,
          currentPaymentStatus: PaymentStatus.PAID,
        },
      },
    ];

    it.each(invalidCases)('nên từ chối: $name', ({ input }) => {
      expect(guard.resolveTransition(input)).toBeNull();
      expectAppError(
        () => guard.assertTransition(input),
        HttpStatus.CONFLICT,
        ERROR_CODES.INVALID_ORDER_TRANSITION,
      );
    });
  });

  describe('mapAdminTargetStatusToAction (FR-019, T-115)', () => {
    it.each([
      { status: OrderStatus.CONFIRMED, expected: OrderTransitionAction.CONFIRM },
      { status: OrderStatus.SHIPPING, expected: OrderTransitionAction.SHIP },
      { status: OrderStatus.DELIVERED, expected: OrderTransitionAction.DELIVER },
      { status: OrderStatus.CANCELLED, expected: OrderTransitionAction.CANCEL },
      { status: OrderStatus.PENDING, expected: null },
    ])('mapAdminTargetStatusToAction($status) -> $expected', ({ status, expected }) => {
      expect(guard.mapAdminTargetStatusToAction(status)).toBe(expected);
    });
  });
});
