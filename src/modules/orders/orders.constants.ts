/**
 * Các hằng số nghiệp vụ lõi cho Pure Services của `OrdersModule`
 * (`T-113`, `BR-003`..`BR-006`, `BR-021`, `BR-022`).
 */
export const FREE_SHIPPING_SUBTOTAL_THRESHOLD = 500_000;
export const BASE_SHIPPING_FEE = 30_000;
export const LARGE_PLANT_SURCHARGE = 20_000;

export const GREEN_POINT_VND_VALUE = 1_000;
export const MAX_POINTS_SUBTOTAL_DIVISOR = 10_000;
export const EARNED_POINTS_AMOUNT_DIVISOR = 20_000;

/**
 * Lý do hủy tự động do hệ thống ghi khi IPN báo thất bại hoặc Cron hủy đơn VNPay quá hạn
 * (`BR-021`, `BR-022` dòng #9, #10).
 */
export const SYSTEM_CANCEL_REASONS = {
  PAYMENT_FAILED: 'PAYMENT_FAILED',
  PAYMENT_EXPIRED: 'PAYMENT_EXPIRED',
} as const;

export type SystemCancelReason = (typeof SYSTEM_CANCEL_REASONS)[keyof typeof SYSTEM_CANCEL_REASONS];

/**
 * Các hằng số validation cho `OrdersModule` Customer COD (`T-114`, `FR-016`, `FR-018`, `BR-020`, `data-model.md`).
 */
export const ORDER_ITEMS_MIN = 1;
export const ORDER_ITEMS_MAX = 20;
export const ORDER_ITEM_QUANTITY_MIN = 1;
export const ORDER_ITEM_QUANTITY_MAX = 99;
export const ORDER_RECEIVER_NAME_MAX_LENGTH = 100;
export const ORDER_PHONE_MAX_LENGTH = 20;
export const ORDER_ADDRESS_MAX_LENGTH = 500;
export const ORDER_CANCEL_REASON_MAX_LENGTH = 500;
export const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

/**
 * Các hằng số nghiệp vụ VNPay Sandbox (`T-206`, `BR-018`, `BR-019`).
 */
export const VNPAY_EXPIRE_MINUTES = 15;
export const VNPAY_CANCEL_GRACE_MINUTES = 5;
export const VNPAY_MAX_PENDING_ORDERS = 2;
export const VNPAY_EXPIRY_BATCH_SIZE = 100;
