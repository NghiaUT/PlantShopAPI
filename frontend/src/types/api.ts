// 13 Enum chuẩn khớp 100% src/common/enums/database.enums.ts
export const UserRole = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const ProductType = {
  PLANT: 'PLANT',
  POT: 'POT',
  SOIL_FERTILIZER: 'SOIL_FERTILIZER',
  MEDICINE: 'MEDICINE',
} as const;
export type ProductType = (typeof ProductType)[keyof typeof ProductType];

export const ProductSize = {
  SMALL: 'SMALL',
  MEDIUM: 'MEDIUM',
  LARGE: 'LARGE',
} as const;
export type ProductSize = (typeof ProductSize)[keyof typeof ProductSize];

export const LightRequirement = {
  LOW_LIGHT: 'LOW_LIGHT',
  MEDIUM_LIGHT: 'MEDIUM_LIGHT',
  BRIGHT_LIGHT: 'BRIGHT_LIGHT',
} as const;
export type LightRequirement = (typeof LightRequirement)[keyof typeof LightRequirement];

export const CareLevel = {
  EASY: 'EASY',
  MEDIUM: 'MEDIUM',
  HARD: 'HARD',
} as const;
export type CareLevel = (typeof CareLevel)[keyof typeof CareLevel];

export const SoilType = {
  STANDARD: 'STANDARD',
  WELL_DRAINING: 'WELL_DRAINING',
  MOISTURE_RETAINING: 'MOISTURE_RETAINING',
} as const;
export type SoilType = (typeof SoilType)[keyof typeof SoilType];

export const PaymentMethod = {
  COD: 'COD',
  VNPAY: 'VNPAY',
} as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const OrderStatus = {
  PENDING: 'PENDING',
  CONFIRMED: 'CONFIRMED',
  SHIPPING: 'SHIPPING',
  DELIVERED: 'DELIVERED',
  CANCELLED: 'CANCELLED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentStatus = {
  UNPAID: 'UNPAID',
  PAID: 'PAID',
  FAILED: 'FAILED',
  EXPIRED: 'EXPIRED',
  REFUND_PENDING: 'REFUND_PENDING',
  REFUNDED: 'REFUNDED',
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const CancelledBy = {
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
  SYSTEM: 'SYSTEM',
} as const;
export type CancelledBy = (typeof CancelledBy)[keyof typeof CancelledBy];

export const ReviewTag = {
  PACKAGING_SAFE: 'PACKAGING_SAFE',
  HEALTHY_ROOTS: 'HEALTHY_ROOTS',
  MATCHES_PHOTO: 'MATCHES_PHOTO',
  FAST_DELIVERY: 'FAST_DELIVERY',
} as const;
export type ReviewTag = (typeof ReviewTag)[keyof typeof ReviewTag];

export const ReviewStatus = {
  VISIBLE: 'VISIBLE',
  HIDDEN: 'HIDDEN',
} as const;
export type ReviewStatus = (typeof ReviewStatus)[keyof typeof ReviewStatus];

export const NotificationType = {
  BACK_IN_STOCK: 'BACK_IN_STOCK',
  AGENT_ORDER_PLACED: 'AGENT_ORDER_PLACED',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export const AgentScope = {
  READ: 'read',
  PLAN: 'plan',
  ORDER: 'order',
} as const;
export type AgentScope = (typeof AgentScope)[keyof typeof AgentScope];

export const ShoppingPlanStatus = {
  DRAFT: 'DRAFT',
  CONVERTED: 'CONVERTED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type ShoppingPlanStatus =
  (typeof ShoppingPlanStatus)[keyof typeof ShoppingPlanStatus];

export const ShoppingPlanItemAvailabilityStatus = {
  OK: 'OK',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  NOT_AVAILABLE: 'NOT_AVAILABLE',
} as const;
export type ShoppingPlanItemAvailabilityStatus =
  (typeof ShoppingPlanItemAvailabilityStatus)[keyof typeof ShoppingPlanItemAvailabilityStatus];

export const CareActionType = {
  WATER: 'WATER',
  FERTILIZE: 'FERTILIZE',
  PRUNE: 'PRUNE',
  MIST: 'MIST',
  NOTE: 'NOTE',
} as const;
export type CareActionType = (typeof CareActionType)[keyof typeof CareActionType];

// 29 mã lỗi chuẩn khớp src/common/constants/error-codes.ts
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  TOO_MANY_REQUESTS: 'TOO_MANY_REQUESTS',
  INTERNAL_SERVER_ERROR: 'INTERNAL_SERVER_ERROR',

  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  INVALID_REFRESH_TOKEN: 'INVALID_REFRESH_TOKEN',
  TOKEN_REUSE_DETECTED: 'TOKEN_REUSE_DETECTED',
  GOOGLE_EMAIL_NOT_VERIFIED: 'GOOGLE_EMAIL_NOT_VERIFIED',
  GOOGLE_ACCOUNT_CONFLICT: 'GOOGLE_ACCOUNT_CONFLICT',
  INVALID_VERIFY_TOKEN: 'INVALID_VERIFY_TOKEN',

  CATEGORY_IN_USE: 'CATEGORY_IN_USE',
  CATEGORY_SLUG_EXISTS: 'CATEGORY_SLUG_EXISTS',
  STOCK_WOULD_BE_NEGATIVE: 'STOCK_WOULD_BE_NEGATIVE',

  INVALID_IMAGE_KEY: 'INVALID_IMAGE_KEY',
  INVALID_FILE_TYPE: 'INVALID_FILE_TYPE',
  FILE_TOO_LARGE: 'FILE_TOO_LARGE',

  DUPLICATE_ORDER_ITEM: 'DUPLICATE_ORDER_ITEM',
  PRODUCT_NOT_AVAILABLE: 'PRODUCT_NOT_AVAILABLE',
  INSUFFICIENT_STOCK: 'INSUFFICIENT_STOCK',
  INVALID_ORDER_TRANSITION: 'INVALID_ORDER_TRANSITION',
  TOO_MANY_PENDING_PAYMENTS: 'TOO_MANY_PENDING_PAYMENTS',

  POINTS_NOT_ENOUGH: 'POINTS_NOT_ENOUGH',
  POINTS_EXCEED_LIMIT: 'POINTS_EXCEED_LIMIT',

  ORDER_ITEM_NOT_FOUND: 'ORDER_ITEM_NOT_FOUND',
  ORDER_NOT_DELIVERED: 'ORDER_NOT_DELIVERED',
  REVIEW_ALREADY_EXISTS: 'REVIEW_ALREADY_EXISTS',

  // Phase 4: Agent PAT, Shopping Plans & Care Plans
  AGENT_SCOPE_DENIED: 'AGENT_SCOPE_DENIED',
  AGENT_TOKEN_LIMIT_REACHED: 'AGENT_TOKEN_LIMIT_REACHED',
  EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER: 'EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER',
  AGENT_PAYMENT_METHOD_NOT_ALLOWED: 'AGENT_PAYMENT_METHOD_NOT_ALLOWED',
  AGENT_POINTS_NOT_ALLOWED: 'AGENT_POINTS_NOT_ALLOWED',
  AGENT_ORDER_AMOUNT_EXCEEDED: 'AGENT_ORDER_AMOUNT_EXCEEDED',
  AGENT_DAILY_ORDER_LIMIT_EXCEEDED: 'AGENT_DAILY_ORDER_LIMIT_EXCEEDED',
  AGENT_ORDER_CANCEL_FORBIDDEN: 'AGENT_ORDER_CANCEL_FORBIDDEN',
  DUPLICATE_PLAN_ITEM: 'DUPLICATE_PLAN_ITEM',
  SHOPPING_PLAN_NOT_DRAFT: 'SHOPPING_PLAN_NOT_DRAFT',
  CARE_PLAN_PLANT_ONLY: 'CARE_PLAN_PLANT_ONLY',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

// Unified Response Envelopes
export interface ApiSuccessResponse<T> {
  statusCode: number;
  message: string;
  data: T;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiPaginatedResponse<T> {
  statusCode: number;
  message: string;
  data: T[];
  meta: PaginationMeta;
}

export interface ValidationErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details: ValidationErrorDetail[] | { productId?: string } | Record<string, unknown> | null;
}

// Health
export interface HealthStatus {
  status: string;
  database?: string;
}

// Auth & Users
export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  greenPoints: number;
  isEmailVerified: boolean;
  createdAt: string;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUserSummary;
}

export interface RegisterResponse {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  greenPoints: number;
  isEmailVerified: boolean;
}

export interface RefreshResponse {
  accessToken: string;
  refreshToken: string;
}

// Categories
export interface Category {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

// Uploads
export interface UploadedImage {
  key: string;
  url: string;
}

// Products
export interface ProductImage {
  id: string;
  key: string;
  url: string;
  sortOrder: number;
}

export interface PublicProductListItem {
  id: string;
  categoryId: string;
  name: string;
  scientificName: string | null;
  productType: ProductType;
  price: number;
  stock: number;
  size: ProductSize | null;
  soilType: SoilType | null;
  lightRequirement: LightRequirement | null;
  careLevel: CareLevel | null;
  isPetFriendly: boolean | null;
  avgRating: number;
  ratingCount: number;
  thumbnailUrl: string | null;
  createdAt: string;
}

export interface RecommendedAccessories {
  pots: PublicProductListItem[];
  soils: PublicProductListItem[];
}

export interface PublicProductDetail {
  id: string;
  categoryId: string;
  name: string;
  scientificName: string | null;
  description: string;
  productType: ProductType;
  price: number;
  stock: number;
  size: ProductSize | null;
  soilType: SoilType | null;
  lightRequirement: LightRequirement | null;
  wateringIntervalDays: number | null;
  careLevel: CareLevel | null;
  isPetFriendly: boolean | null;
  toxicityNote: string | null;
  careTips: string[] | null;
  avgRating: number;
  ratingCount: number;
  images: ProductImage[];
  recommendedAccessories: RecommendedAccessories;
  createdAt: string;
}

export interface RecommendedPlant extends PublicProductListItem {
  wateringIntervalDays: number | null;
  matchScore: number;
  reasons: string[];
  warnings: string[];
}

export interface AdminProductListItem extends PublicProductListItem {
  isActive: boolean;
  updatedAt: string;
}

export interface AdminProductDetail {
  id: string;
  categoryId: string;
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
  avgRating: number;
  ratingCount: number;
  images: ProductImage[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductPayload {
  categoryId: string;
  name: string;
  description: string;
  productType: ProductType;
  price: number;
  imageKeys: string[];
  isActive?: boolean;
  size?: ProductSize | null;
  soilType?: SoilType | null;
  lightRequirement?: LightRequirement | null;
  wateringIntervalDays?: number | null;
  careLevel?: CareLevel | null;
  isPetFriendly?: boolean | null;
  scientificName?: string | null;
  toxicityNote?: string | null;
  careTips?: string[] | null;
}

export type UpdateProductPayload = Partial<Omit<CreateProductPayload, 'productType'>>;

// Orders & Payments
export interface OrderItem {
  id: string;
  productId: string;
  productName: string;
  productType: ProductType;
  size: ProductSize | null;
  unitPrice: number;
  quantity: number;
  isReviewed?: boolean;
}

export interface OrderListItem {
  id: string;
  userId: string;
  receiverName: string;
  phone: string;
  address: string;
  paymentMethod: PaymentMethod;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
  subtotal: number;
  shippingFee: number;
  usedPoints: number;
  discountAmount: number;
  earnedPoints: number;
  totalAmount: number;
  cancelReason: string | null;
  cancelledBy: CancelledBy | null;
  paymentExpiresAt: string | null;
  createdByAgentTokenId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderDetail extends OrderListItem {
  items: OrderItem[];
}

export interface CreateOrderPayload {
  items: Array<{ productId: string; quantity: number }>;
  receiverName: string;
  phone: string;
  address: string;
  paymentMethod: PaymentMethod;
  usedPoints: number;
  shoppingPlanId?: string;
}

export interface CreateOrderResponse extends OrderDetail {
  paymentUrl?: string;
}

export interface VnpayReturnResponse {
  orderId: string;
  vnpResponseCode: string;
  orderStatus: OrderStatus;
  paymentStatus: PaymentStatus;
}

// Reviews
export interface PublicReviewAuthor {
  fullName: string;
}

export interface PublicReviewItem {
  id: string;
  productId: string;
  rating: number;
  comment: string | null;
  tags: ReviewTag[];
  author: PublicReviewAuthor;
  createdAt: string;
}

export interface ReviewResponse {
  id: string;
  userId: string;
  productId: string;
  orderItemId: string;
  rating: number;
  comment: string | null;
  tags: ReviewTag[];
  status: ReviewStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReviewListItem extends ReviewResponse {
  author: PublicReviewAuthor;
}

export interface CreateReviewPayload {
  orderItemId: string;
  rating: number;
  tags?: ReviewTag[];
  comment?: string;
}

// Wishlists & Notifications
export interface WishlistItem {
  id: string;
  productId: string;
  isAvailable: boolean;
  product: PublicProductListItem;
  createdAt: string;
}

export interface NotificationMetadata {
  productId?: string;
  orderId?: string;
  tokenId?: string;
  tokenName?: string;
  totalAmount?: number;
}

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  metadata: NotificationMetadata;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
}

// Phase 4: Agent Tokens & Audit Logs
export type AgentTokenExpiryDays = 7 | 30 | 90;

export interface CreateAgentTokenPayload {
  name: string;
  scopes: AgentScope[];
  expiresInDays: AgentTokenExpiryDays;
  allowUsePoints?: boolean;
  maxOrdersPerDay?: number;
  maxOrderSubtotal?: number;
  shippingReceiverName?: string;
  shippingPhone?: string;
  shippingAddress?: string;
}

export interface CreateAgentTokenResponse {
  id: string;
  name: string;
  token: string;
  tokenPrefix: string;
  scopes: AgentScope[];
  allowUsePoints: boolean;
  maxOrdersPerDay: number | null;
  maxOrderSubtotal: number | null;
  shippingReceiverName: string | null;
  shippingPhone: string | null;
  shippingAddress: string | null;
  expiresAt: string;
  createdAt: string;
}

export interface AgentToken {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: AgentScope[];
  allowUsePoints: boolean;
  maxOrdersPerDay: number | null;
  maxOrderSubtotal: number | null;
  shippingReceiverName: string | null;
  shippingPhone: string | null;
  shippingAddress: string | null;
  expiresAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface RevokeAgentTokenResponse {
  id: string;
  revokedAt: string;
}

export interface AgentAuditLog {
  id: string;
  tokenId: string | null;
  tokenPrefix: string;
  mcpTool: string | null;
  method: string;
  path: string;
  statusCode: number;
  errorCode: string | null;
  resourceType: string | null;
  resourceId: string | null;
  summary: string | null;
  createdAt: string;
}

// Phase 4: Shopping Plans & Checkout Preview
export interface ShoppingPlanSpaceProfile {
  lightRequirement?: LightRequirement;
  hasPets?: boolean;
  wateringIntervalDays?: number;
  roomNote?: string;
}

export interface ShoppingPlanItem {
  id: string;
  productId: string;
  productName: string;
  productType: ProductType;
  size: ProductSize | null;
  price: number;
  stock: number;
  isAvailable: boolean;
  quantity: number;
  rationale: string | null;
  warnings: string[];
}

export interface ShoppingPlanListItem {
  id: string;
  title: string;
  spaceProfile: ShoppingPlanSpaceProfile | null;
  budgetVnd: number | null;
  status: ShoppingPlanStatus;
  convertedOrderId: string | null;
  notes: string | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ShoppingPlan {
  id: string;
  title: string;
  spaceProfile: ShoppingPlanSpaceProfile | null;
  budgetVnd: number | null;
  status: ShoppingPlanStatus;
  convertedOrderId: string | null;
  notes: string | null;
  items: ShoppingPlanItem[];
  createdAt: string;
  updatedAt: string;
}

export interface CheckoutPreviewPricing {
  subtotal: number;
  shippingFee: number;
  maxUsedPoints: number;
  usedPoints: number;
  discountAmount: number;
  totalAmount: number;
  earnedPoints: number;
}

export interface CheckoutPreviewItem {
  productId: string;
  productName: string;
  unitPrice: number;
  quantity: number;
  availableStock: number;
  availabilityStatus: ShoppingPlanItemAvailabilityStatus;
  rationale: string | null;
  warnings: string[];
}

export interface ShoppingPlanCheckoutPreview {
  planId: string;
  status: ShoppingPlanStatus;
  canCheckout: boolean;
  handoffUrl: string;
  pricing: CheckoutPreviewPricing;
  budgetVnd: number | null;
  isWithinBudget: boolean | null;
  items: CheckoutPreviewItem[];
}

// Phase 4: Care Plans & Care Logs
export interface CareLog {
  id: string;
  carePlanId: string;
  actionType: CareActionType;
  note: string | null;
  performedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CarePlan {
  id: string;
  userId: string;
  productId: string;
  orderItemId: string | null;
  nickname: string;
  lightNote: string | null;
  wateringIntervalDays: number;
  careTips: string[];
  lastWateredAt: string | null;
  isActive: boolean;
  nextWateringDate: string;
  isDue: boolean;
  overdueDays: number;
  createdAt: string;
  updatedAt: string;
}

export interface DueCarePlanItem extends CarePlan {
  todayGmt7: string;
}

export interface CarePlanDetail extends CarePlan {
  logs: CareLog[];
}

export interface CreateCarePlanPayload {
  orderItemId?: string;
  productId?: string;
  nickname?: string;
  lightNote?: string | null;
  wateringIntervalDays?: number;
  careTips?: string[];
  lastWateredAt?: string | null;
}

export interface UpdateCarePlanPayload {
  nickname?: string;
  wateringIntervalDays?: number;
  lightNote?: string | null;
  careTips?: string[];
  isActive?: boolean;
}

export interface CreateCareLogPayload {
  actionType: CareActionType;
  note?: string | null;
  performedAt?: string;
}

export interface CreateCareLogResponse {
  log: CareLog;
  carePlan: CarePlan;
}

export interface DeleteCarePlanResponse {
  deleted: boolean;
}
