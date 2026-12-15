/**
 * Các Enum chuẩn cho Phase 1 (`docs/architecture/data-model.md` mục 3).
 *
 * Lưu ý: 3 Enum của Phase 2 (`ReviewTag`, `ReviewStatus`, `NotificationType`)
 * sẽ được bổ sung khi triển khai Phase 2 (`T-201`).
 */

export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
}

export enum ProductType {
  PLANT = 'PLANT',
  POT = 'POT',
  SOIL_FERTILIZER = 'SOIL_FERTILIZER',
  MEDICINE = 'MEDICINE',
}

export enum ProductSize {
  SMALL = 'SMALL',
  MEDIUM = 'MEDIUM',
  LARGE = 'LARGE',
}

export enum LightRequirement {
  LOW_LIGHT = 'LOW_LIGHT',
  MEDIUM_LIGHT = 'MEDIUM_LIGHT',
  BRIGHT_LIGHT = 'BRIGHT_LIGHT',
}

export enum CareLevel {
  EASY = 'EASY',
  MEDIUM = 'MEDIUM',
  HARD = 'HARD',
}

export enum SoilType {
  STANDARD = 'STANDARD',
  WELL_DRAINING = 'WELL_DRAINING',
  MOISTURE_RETAINING = 'MOISTURE_RETAINING',
}

export enum PaymentMethod {
  COD = 'COD',
  VNPAY = 'VNPAY',
}

export enum OrderStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  SHIPPING = 'SHIPPING',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentStatus {
  UNPAID = 'UNPAID',
  PAID = 'PAID',
  FAILED = 'FAILED',
  EXPIRED = 'EXPIRED',
  REFUND_PENDING = 'REFUND_PENDING',
  REFUNDED = 'REFUNDED',
}

export enum CancelledBy {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
  SYSTEM = 'SYSTEM',
}

/**
 * Tên kiểu ENUM trong PostgreSQL dùng chung giữa Migration (`InitPhase1Schema`)
 * và các TypeORM Entity (`@Column({ type: 'enum', enum: ..., enumName: PG_ENUM_NAMES... })`).
 */
export const PG_ENUM_NAMES = {
  USER_ROLE: 'user_role_enum',
  PRODUCT_TYPE: 'product_type_enum',
  PRODUCT_SIZE: 'product_size_enum',
  LIGHT_REQUIREMENT: 'light_requirement_enum',
  CARE_LEVEL: 'care_level_enum',
  SOIL_TYPE: 'soil_type_enum',
  PAYMENT_METHOD: 'payment_method_enum',
  ORDER_STATUS: 'order_status_enum',
  PAYMENT_STATUS: 'payment_status_enum',
  CANCELLED_BY: 'cancelled_by_enum',
} as const;
