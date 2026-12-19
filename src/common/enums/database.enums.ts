/**
 * Các Enum chuẩn cho Phase 1 & Phase 2 (`docs/architecture/data-model.md` mục 3).
 *
 * Bao gồm 13 Enum: 10 Enum Phase 1 (`InitPhase1Schema`) và 3 Enum Phase 2
 * (`ReviewTag`, `ReviewStatus`, `NotificationType` — `T-201`, `AddPhase2Tables`).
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

export enum ReviewTag {
  PACKAGING_SAFE = 'PACKAGING_SAFE',
  HEALTHY_ROOTS = 'HEALTHY_ROOTS',
  MATCHES_PHOTO = 'MATCHES_PHOTO',
  FAST_DELIVERY = 'FAST_DELIVERY',
}

export enum ReviewStatus {
  VISIBLE = 'VISIBLE',
  HIDDEN = 'HIDDEN',
}

export enum NotificationType {
  BACK_IN_STOCK = 'BACK_IN_STOCK',
}

/**
 * Tên kiểu ENUM trong PostgreSQL dùng chung giữa Migrations (`InitPhase1Schema`, `AddPhase2Tables`)
 * và các TypeORM Entity (`@Column({ type: 'enum', enum: ..., enumName: PG_ENUM_NAMES... })`).
 *
 * Lưu ý: `ReviewTag` lưu dưới dạng `jsonb` array trong `reviews.tags`, không tạo PostgreSQL ENUM type.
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
  REVIEW_STATUS: 'review_status_enum',
  NOTIFICATION_TYPE: 'notification_type_enum',
} as const;
