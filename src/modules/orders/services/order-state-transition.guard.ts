import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../../common/enums/database.enums';
import { SYSTEM_CANCEL_REASONS, type SystemCancelReason } from '../orders.constants';
import { AppException } from '../../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../../common/constants/error-codes';

/**
 * Tác nhân kích hoạt chuyển trạng thái đơn hàng (`BR-021`, `BR-022`).
 */
export enum OrderTransitionActor {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
  SYSTEM_IPN = 'SYSTEM_IPN',
  SYSTEM_CRON = 'SYSTEM_CRON',
}

/**
 * Hành động chuyển trạng thái trong ma trận 18 dòng State Machine (`BR-022`).
 */
export enum OrderTransitionAction {
  CREATE = 'CREATE',
  CONFIRM = 'CONFIRM',
  SHIP = 'SHIP',
  DELIVER = 'DELIVER',
  CANCEL = 'CANCEL',
  IPN_PAYMENT_SUCCESS = 'IPN_PAYMENT_SUCCESS',
  IPN_PAYMENT_FAILED = 'IPN_PAYMENT_FAILED',
  EXPIRE_PAYMENT = 'EXPIRE_PAYMENT',
  CONFIRM_REFUND = 'CONFIRM_REFUND',
}

/**
 * Đầu vào kiểm tra một bước chuyển trạng thái đơn hàng (`BR-022`).
 */
export interface OrderTransitionInput {
  paymentMethod: PaymentMethod;
  /** `null` khi tạo đơn mới (dòng #1, #7 trong bảng `BR-022`). */
  currentOrderStatus: OrderStatus | null;
  /** `null` khi tạo đơn mới (dòng #1, #7 trong bảng `BR-022`). */
  currentPaymentStatus: PaymentStatus | null;
  actor: OrderTransitionActor;
  action: OrderTransitionAction;
  /** Guard cho dòng #4 & #18 (`DELIVER`): phải là `false` (mặc định `false`). */
  isPointsAwarded?: boolean;
  /** Guard cho dòng #10 (`EXPIRE_PAYMENT`): đơn đã quá `paymentExpiresAt + 5 phút` (mặc định `true`). */
  isPaymentExpired?: boolean;
}

/**
 * Cờ tác động phụ cần thực thi CHỈ KHI câu lệnh atomic `UPDATE` trả về `affected === 1` (`BR-022`, `ADR-007`).
 */
export interface OrderTransitionSideEffects {
  deductStock: boolean;
  deductUsedPoints: boolean;
  createVnpayPayment: boolean;
  /** Lưu ý `BR-017`: hoàn kho do hủy đơn TUYỆT ĐỐI KHÔNG phát sự kiện `product.restocked`. */
  restoreStock: boolean;
  refundUsedPoints: boolean;
  /** Đặt `is_points_awarded = true` và cộng `earnedPoints` đúng 1 lần (P3, dòng #4 & #18). */
  awardEarnedPoints: boolean;
  saveVnpayTransaction: boolean;
  logLateIpnError: boolean;
  requiresCancelReason: boolean;
  cancelledBy: CancelledBy | null;
  systemCancelReason: SystemCancelReason | null;
}

/**
 * Điều kiện `WHERE` mà caller phải đưa vào câu lệnh atomic `UPDATE orders ... WHERE ...` (`BR-022`, `ADR-007`).
 */
export interface OrderTransitionWhereGuard {
  orderStatus: OrderStatus | null;
  paymentStatus: PaymentStatus | null;
  requirePointsNotAwarded: boolean;
  requirePaymentGraceExpired: boolean;
}

/**
 * Kết quả phân giải chuyển trạng thái hợp lệ theo bảng 18 dòng State Machine (`BR-022`).
 */
export interface OrderTransitionResult {
  /** Số thứ tự dòng (1..18) tương ứng bảng State Machine `BR-022`. */
  ruleNumber: number;
  nextOrderStatus: OrderStatus;
  nextPaymentStatus: PaymentStatus;
  whereGuard: OrderTransitionWhereGuard;
  effects: OrderTransitionSideEffects;
}

/**
 * Kết quả khi lookup bảng rule data-driven
 */
interface OrderTransitionRule extends OrderTransitionResult {
  paymentMethod: PaymentMethod;
  actor: OrderTransitionActor;
  action: OrderTransitionAction;
  currentOrderStatus: OrderStatus | null;
  currentPaymentStatus: PaymentStatus | null;
}

/**
 * Helper tạo object effects
 */
function createEffects(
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

/**
 * Helper tạo object whereGuard
 */
function createWhereGuard(
  overrides: Partial<OrderTransitionWhereGuard> = {},
): OrderTransitionWhereGuard {
  return {
    orderStatus: null,
    paymentStatus: null,
    requirePointsNotAwarded: false,
    requirePaymentGraceExpired: false,
    ...overrides,
  };
}

/** Bảng chứa rule để xây dựng rule map (sau này có thể bổ sung thêm phương thức thanh toán khác) */

const ORDER_TRANSITION_RULES: readonly OrderTransitionRule[] = [
  // ================= COD =================

  // #1 CREATE
  {
    ruleNumber: 1,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.CUSTOMER,
    action: OrderTransitionAction.CREATE,
    currentOrderStatus: null,
    currentPaymentStatus: null,
    nextOrderStatus: OrderStatus.PENDING,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      deductStock: true,
      deductUsedPoints: true,
    }),
  },

  // #2 CONFIRM
  {
    ruleNumber: 2,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CONFIRM,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CONFIRMED,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects(),
  },

  // #3 SHIP
  {
    ruleNumber: 3,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.SHIP,
    currentOrderStatus: OrderStatus.CONFIRMED,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.SHIPPING,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects(),
  },

  // #4 DELIVER
  {
    ruleNumber: 4,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.DELIVER,
    currentOrderStatus: OrderStatus.SHIPPING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.DELIVERED,
    nextPaymentStatus: PaymentStatus.PAID,
    whereGuard: createWhereGuard({
      requirePointsNotAwarded: true,
    }),
    effects: createEffects({
      awardEarnedPoints: true,
    }),
  },

  // #5 CANCEL - CUSTOMER
  {
    ruleNumber: 5,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.CUSTOMER,
    action: OrderTransitionAction.CANCEL,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      cancelledBy: CancelledBy.CUSTOMER,
    }),
  },

  // #6 CANCEL - ADMIN
  ...[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPING].map((status) => ({
    ruleNumber: 6,
    paymentMethod: PaymentMethod.COD,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CANCEL,
    currentOrderStatus: status,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      requiresCancelReason: true,
      cancelledBy: CancelledBy.ADMIN,
    }),
  })),

  // ================= VNPAY =================

  // #7 CREATE
  {
    ruleNumber: 7,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.CUSTOMER,
    action: OrderTransitionAction.CREATE,
    currentOrderStatus: null,
    currentPaymentStatus: null,
    nextOrderStatus: OrderStatus.PENDING,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      deductStock: true,
      deductUsedPoints: true,
      createVnpayPayment: true,
    }),
  },

  // #8 IPN PAYMENT SUCCESS
  {
    ruleNumber: 8,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.SYSTEM_IPN,
    action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.PENDING,
    nextPaymentStatus: PaymentStatus.PAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      saveVnpayTransaction: true,
    }),
  },

  // #9 IPN PAYMENT FAILED
  {
    ruleNumber: 9,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.SYSTEM_IPN,
    action: OrderTransitionAction.IPN_PAYMENT_FAILED,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.FAILED,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      cancelledBy: CancelledBy.SYSTEM,
      systemCancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_FAILED,
    }),
  },

  // #10 EXPIRE PAYMENT
  {
    ruleNumber: 10,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.SYSTEM_CRON,
    action: OrderTransitionAction.EXPIRE_PAYMENT,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.EXPIRED,
    whereGuard: createWhereGuard({
      requirePaymentGraceExpired: true,
    }),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      cancelledBy: CancelledBy.SYSTEM,
      systemCancelReason: SYSTEM_CANCEL_REASONS.PAYMENT_EXPIRED,
    }),
  },

  // #11 CANCEL - CUSTOMER
  {
    ruleNumber: 11,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.CUSTOMER,
    action: OrderTransitionAction.CANCEL,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      cancelledBy: CancelledBy.CUSTOMER,
    }),
  },

  // #12 CANCEL - ADMIN
  {
    ruleNumber: 12,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CANCEL,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.UNPAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.UNPAID,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      requiresCancelReason: true,
      cancelledBy: CancelledBy.ADMIN,
    }),
  },

  // #13 CONFIRM
  {
    ruleNumber: 13,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CONFIRM,
    currentOrderStatus: OrderStatus.PENDING,
    currentPaymentStatus: PaymentStatus.PAID,
    nextOrderStatus: OrderStatus.CONFIRMED,
    nextPaymentStatus: PaymentStatus.PAID,
    whereGuard: createWhereGuard(),
    effects: createEffects(),
  },

  // #14 SHIP
  {
    ruleNumber: 14,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.SHIP,
    currentOrderStatus: OrderStatus.CONFIRMED,
    currentPaymentStatus: PaymentStatus.PAID,
    nextOrderStatus: OrderStatus.SHIPPING,
    nextPaymentStatus: PaymentStatus.PAID,
    whereGuard: createWhereGuard(),
    effects: createEffects(),
  },

  // #15 CANCEL - ADMIN (PAID)
  ...[OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.SHIPPING].map((status) => ({
    ruleNumber: 15,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CANCEL,
    currentOrderStatus: status,
    currentPaymentStatus: PaymentStatus.PAID,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.REFUND_PENDING,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      restoreStock: true,
      refundUsedPoints: true,
      requiresCancelReason: true,
      cancelledBy: CancelledBy.ADMIN,
    }),
  })),

  // #16 LATE IPN
  ...[PaymentStatus.UNPAID, PaymentStatus.EXPIRED].map((status) => ({
    ruleNumber: 16,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.SYSTEM_IPN,
    action: OrderTransitionAction.IPN_PAYMENT_SUCCESS,
    currentOrderStatus: OrderStatus.CANCELLED,
    currentPaymentStatus: status,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.REFUND_PENDING,
    whereGuard: createWhereGuard(),
    effects: createEffects({
      saveVnpayTransaction: true,
      logLateIpnError: true,
    }),
  })),

  // #17 CONFIRM REFUND
  {
    ruleNumber: 17,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.CONFIRM_REFUND,
    currentOrderStatus: OrderStatus.CANCELLED,
    currentPaymentStatus: PaymentStatus.REFUND_PENDING,
    nextOrderStatus: OrderStatus.CANCELLED,
    nextPaymentStatus: PaymentStatus.REFUNDED,
    whereGuard: createWhereGuard(),
    effects: createEffects(),
  },

  // #18 DELIVER
  {
    ruleNumber: 18,
    paymentMethod: PaymentMethod.VNPAY,
    actor: OrderTransitionActor.ADMIN,
    action: OrderTransitionAction.DELIVER,
    currentOrderStatus: OrderStatus.SHIPPING,
    currentPaymentStatus: PaymentStatus.PAID,
    nextOrderStatus: OrderStatus.DELIVERED,
    nextPaymentStatus: PaymentStatus.PAID,
    whereGuard: createWhereGuard({
      requirePointsNotAwarded: true,
    }),
    effects: createEffects({
      awardEarnedPoints: true,
    }),
  },
];

/**
 * Helper tạo key cho mỗi rule trong table
 */
function createRuleKey(input: OrderTransitionInput) {
  return JSON.stringify([
    input.paymentMethod,
    input.actor,
    input.action,
    input.currentOrderStatus,
    input.currentPaymentStatus,
  ]);
}

/**
 * Hàm xây dựng một rule map để lookup nhanh bằng key JSON.stringify
 * @returns order rule map có thể lookup qua key
 */
function buildRuleMap(): ReadonlyMap<string, OrderTransitionRule> {
  const map = new Map<string, OrderTransitionRule>();

  for (const rule of ORDER_TRANSITION_RULES) {
    const key = createRuleKey(rule);

    if (map.has(key)) {
      throw new Error(`Duplicate order transition rule: ${key}`);
    }

    // Chuẩn hóa rule với orderStatus và paymentStatus hiện tại
    // Đảm bảo mọi UPDATE đều tương ứng với status hiện tại trước khi chuyển
    const normalizedRule: OrderTransitionRule = {
      ...rule,
      whereGuard: {
        ...rule.whereGuard,
        orderStatus: rule.currentOrderStatus,
        paymentStatus: rule.currentPaymentStatus,
      },
    };

    map.set(key, normalizedRule);
  }

  return map;
}

/** Bảng order rule map chính để lookup */
const ORDER_RULE_MAP = buildRuleMap();

/** Bảng chuyển trạng thái dựa trên orderStatus */
const ADMIN_STATUS_ACTION_MAP: Partial<Record<OrderStatus, OrderTransitionAction>> = {
  [OrderStatus.CONFIRMED]: OrderTransitionAction.CONFIRM,
  [OrderStatus.SHIPPING]: OrderTransitionAction.SHIP,
  [OrderStatus.DELIVERED]: OrderTransitionAction.DELIVER,
  [OrderStatus.CANCELLED]: OrderTransitionAction.CANCEL,
};

/**
 * Pure Domain Service xác thực ma trận 18 dòng State Machine cho đơn hàng & thanh toán
 * (`T-113`, `BR-021`, `BR-022`, `ADR-007`, `ADR-008`, `docs/architecture/architecture.md` mục 4).
 *
 * Lưu ý: Tuyệt đối KHÔNG inject TypeORM `Repository` hay `DataSource` vào service này.
 */
@Injectable()
export class OrderStateTransitionGuard {
  /**
   * Tra cứu dòng chuyển trạng thái hợp lệ trong bảng 18 dòng `BR-022`.
   * Trả về `null` nếu tổ hợp đầu vào không khớp bất kỳ dòng nào.
   */
  resolveTransition(input: OrderTransitionInput): OrderTransitionResult | null {
    // Khai báo bảng rule data-driven (tránh chuỗi if/else rải rác — AGENTS.md mục 4.1) phủ đủ 18 dòng BR-022:
    //
    // --- COD (#1..#6) ---
    // #1:  COD   | CUSTOMER    | CREATE              | (null, null)                          -> (PENDING, UNPAID)
    //      effects: deductStock, deductUsedPoints
    // #2:  COD   | ADMIN       | CONFIRM             | (PENDING, UNPAID)                     -> (CONFIRMED, UNPAID)
    //      effects: không đổi
    // #3:  COD   | ADMIN       | SHIP                | (CONFIRMED, UNPAID)                   -> (SHIPPING, UNPAID)
    //      effects: không đổi
    // #4:  COD   | ADMIN       | DELIVER             | (SHIPPING, UNPAID), !isPointsAwarded  -> (DELIVERED, PAID)
    //      whereGuard: requirePointsNotAwarded = true | effects: awardEarnedPoints
    // #5:  COD   | CUSTOMER    | CANCEL              | (PENDING, UNPAID)                     -> (CANCELLED, UNPAID)
    //      effects: restoreStock, refundUsedPoints, cancelledBy = CUSTOMER
    // #6:  COD   | ADMIN       | CANCEL              | (PENDING|CONFIRMED|SHIPPING, UNPAID)  -> (CANCELLED, UNPAID)
    //      effects: restoreStock, refundUsedPoints, requiresCancelReason, cancelledBy = ADMIN
    //
    // --- VNPAY (#7..#18) ---
    // #7:  VNPAY | CUSTOMER    | CREATE              | (null, null)                          -> (PENDING, UNPAID)
    //      effects: deductStock, deductUsedPoints, createVnpayPayment
    // #8:  VNPAY | SYSTEM_IPN  | IPN_PAYMENT_SUCCESS | (PENDING, UNPAID)                     -> (PENDING, PAID)
    //      effects: saveVnpayTransaction
    // #9:  VNPAY | SYSTEM_IPN  | IPN_PAYMENT_FAILED  | (PENDING, UNPAID)                     -> (CANCELLED, FAILED)
    //      effects: restoreStock, refundUsedPoints, cancelledBy = SYSTEM, systemCancelReason = PAYMENT_FAILED
    // #10: VNPAY | SYSTEM_CRON | EXPIRE_PAYMENT      | (PENDING, UNPAID), isPaymentExpired   -> (CANCELLED, EXPIRED)
    //      whereGuard: requirePaymentGraceExpired = true
    //      effects: restoreStock, refundUsedPoints, cancelledBy = SYSTEM, systemCancelReason = PAYMENT_EXPIRED
    // #11: VNPAY | CUSTOMER    | CANCEL              | (PENDING, UNPAID)                     -> (CANCELLED, UNPAID)
    //      effects: restoreStock, refundUsedPoints, cancelledBy = CUSTOMER
    // #12: VNPAY | ADMIN       | CANCEL              | (PENDING, UNPAID)                     -> (CANCELLED, UNPAID)
    //      effects: restoreStock, refundUsedPoints, requiresCancelReason, cancelledBy = ADMIN
    // #13: VNPAY | ADMIN       | CONFIRM             | (PENDING, PAID)                       -> (CONFIRMED, PAID)
    //      effects: không đổi
    // #14: VNPAY | ADMIN       | SHIP                | (CONFIRMED, PAID)                     -> (SHIPPING, PAID)
    //      effects: không đổi
    // #15: VNPAY | ADMIN       | CANCEL              | (PENDING|CONFIRMED|SHIPPING, PAID)    -> (CANCELLED, REFUND_PENDING)
    //      effects: restoreStock, refundUsedPoints, requiresCancelReason, cancelledBy = ADMIN
    // #16: VNPAY | SYSTEM_IPN  | IPN_PAYMENT_SUCCESS | (CANCELLED, UNPAID|EXPIRED)           -> (CANCELLED, REFUND_PENDING)
    //      effects: saveVnpayTransaction, logLateIpnError
    // #17: VNPAY | ADMIN       | CONFIRM_REFUND      | (CANCELLED, REFUND_PENDING)           -> (CANCELLED, REFUNDED)
    //      effects: không đổi (ghi nhận đã hoàn tiền thủ công ngoài hệ thống)
    // #18: VNPAY | ADMIN       | DELIVER             | (SHIPPING, PAID), !isPointsAwarded    -> (DELIVERED, PAID)
    //      whereGuard: requirePointsNotAwarded = true | effects: awardEarnedPoints
    //
    // Lưu ý quan trọng:
    // - Mọi tổ hợp không khớp 18 dòng trên -> trả về `null`.
    // - Caller (`OrdersService`, `PaymentsService`, `VnpayOrderExpiryJob`) CHỈ chạy side effects khi atomic `UPDATE`
    //   có `affected === 1` (`BR-022`, `ADR-007`), và `restoreStock` KHÔNG phát `product.restocked` (`BR-017`).
    // - Out-of-Scope V1: Không cho khách tự hủy sau `CONFIRMED` hoặc VNPay `PAID`; không đổi/trả sau `DELIVERED`;
    //   Admin không được set `paymentStatus` trực tiếp (`BR-020`).
    // Lookup rule bằng composite key.
    const key = createRuleKey(input);
    const rule = ORDER_RULE_MAP.get(key);

    if (!rule) {
      return null;
    }

    // Validate lại hai trường hợp isPointAwarded và isPaymentExpired
    if (rule.whereGuard.requirePointsNotAwarded && (input.isPointsAwarded ?? false)) {
      return null;
    }

    if (rule.whereGuard.requirePaymentGraceExpired && !(input.isPaymentExpired ?? true)) {
      return null;
    }

    return {
      ruleNumber: rule.ruleNumber,
      nextOrderStatus: rule.nextOrderStatus,
      nextPaymentStatus: rule.nextPaymentStatus,
      whereGuard: { ...rule.whereGuard },
      effects: { ...rule.effects },
    };
  }

  /**
   * Kiểm tra và trả kết quả chuyển trạng thái; ném `409 INVALID_ORDER_TRANSITION` nếu không hợp lệ (`BR-022`).
   */
  assertTransition(input: OrderTransitionInput): OrderTransitionResult {
    const result = this.resolveTransition(input);
    if (result === null)
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.INVALID_ORDER_TRANSITION,
        message: 'Không thể chuyển đổi trạng thái đơn hàng',
      });
    return result;
  }

  /**
   * Ánh xạ `targetStatus` từ `PATCH /api/v1/admin/orders/:id/status` sang `OrderTransitionAction` (`FR-019`, `T-115`).
   */
  mapAdminTargetStatusToAction(targetStatus: OrderStatus): OrderTransitionAction | null {
    return ADMIN_STATUS_ACTION_MAP[targetStatus] ?? null;
  }
}
