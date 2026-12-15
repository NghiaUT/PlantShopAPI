import {
  CareLevel,
  LightRequirement,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
  SoilType,
  UserRole,
} from '../../common/enums/database.enums';

/**
 * Hằng số và kiểu dữ liệu cho Seed Data idempotent (`T-116`, `NFR-015`, `DM-6`).
 */

export const SEED_DEFAULT_PASSWORD = 'PlantShop@123';
export const SEED_BCRYPT_ROUNDS = 10;

export const SEED_ACCOUNT_EMAILS = {
  ADMIN: 'admin@plantshop.local',
  CUSTOMER_1: 'customer1@plantshop.local',
  CUSTOMER_2: 'customer2@plantshop.local',
} as const;

export interface SeedUserInput {
  id: string;
  email: string;
  passwordPlain: string;
  fullName: string;
  role: UserRole;
  greenPoints: number;
  isEmailVerified: boolean;
}

export interface SeedCategoryInput {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
}

export interface SeedAssetInput {
  /** Tên file nguồn nằm trong `src/database/seeds/assets/` (vd: `plant-monstera.jpg`). */
  sourceFileName: string;
  /**
   * Key đích lưu trong `product_images.key` và `${UPLOAD_DIR}/<targetKey>`.
   * Bắt buộc khớp `PRODUCT_IMAGE_KEY_REGEX` (`^products/<uuid>.(jpg|png|webp)$`).
   */
  targetKey: string;
}

export interface SeedProductInput {
  id: string;
  categorySlug: string;
  name: string;
  scientificName: string | null;
  description: string;
  productType: ProductType;
  price: number;
  stock: number;
  isActive: boolean;
  size: ProductSize | null;
  soilType: SoilType | null;
  lightRequirement: LightRequirement | null;
  wateringIntervalDays: number | null;
  careLevel: CareLevel | null;
  isPetFriendly: boolean | null;
  toxicityNote: string | null;
  careTips: string[] | null;
  imageKeys: string[];
}

export interface SeedOrderItemInput {
  id: string;
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
}

export interface SeedOrderInput {
  id: string;
  customerEmail: string;
  orderStatus: OrderStatus;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  subtotal: number;
  shippingFee: number;
  discountAmount: number;
  totalAmount: number;
  usedPoints: number;
  earnedPoints: number;
  isPointsAwarded: boolean;
  recipientName: string;
  recipientPhone: string;
  shippingAddress: string;
  items: SeedOrderItemInput[];
}

/**
 * Tạo UUID cố định (deterministic) cho dữ liệu seed để chạy lặp lại idempotent.
 */
export function makeSeedUuid(prefixHex8: string, sequence: number): string {
  return `${prefixHex8}-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}
