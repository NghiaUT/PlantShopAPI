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
