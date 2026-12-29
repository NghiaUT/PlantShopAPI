import {
  OrderStatus,
  PaymentStatus,
  ProductType,
  ReviewStatus,
} from '../../types/api';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  PRODUCT_TYPE_LABELS,
  REVIEW_STATUS_LABELS,
} from '../../lib/format';
import { Badge, type BadgeTone } from './Badge';

const ORDER_STATUS_TONES: Record<OrderStatus, BadgeTone> = {
  [OrderStatus.PENDING]: 'amber',
  [OrderStatus.CONFIRMED]: 'blue',
  [OrderStatus.SHIPPING]: 'blue',
  [OrderStatus.DELIVERED]: 'green',
  [OrderStatus.CANCELLED]: 'red',
};

const PAYMENT_STATUS_TONES: Record<PaymentStatus, BadgeTone> = {
  [PaymentStatus.UNPAID]: 'neutral',
  [PaymentStatus.PAID]: 'green',
  [PaymentStatus.FAILED]: 'red',
  [PaymentStatus.EXPIRED]: 'amber',
  [PaymentStatus.REFUND_PENDING]: 'amber',
  [PaymentStatus.REFUNDED]: 'blue',
};

const PRODUCT_TYPE_TONES: Record<ProductType, BadgeTone> = {
  [ProductType.PLANT]: 'green',
  [ProductType.POT]: 'amber',
  [ProductType.SOIL_FERTILIZER]: 'neutral',
  [ProductType.MEDICINE]: 'blue',
};

const REVIEW_STATUS_TONES: Record<ReviewStatus, BadgeTone> = {
  [ReviewStatus.VISIBLE]: 'green',
  [ReviewStatus.HIDDEN]: 'neutral',
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_STATUS_TONES[status]}>{ORDER_STATUS_LABELS[status]}</Badge>;
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={PAYMENT_STATUS_TONES[status]}>{PAYMENT_STATUS_LABELS[status]}</Badge>;
}

export function ProductTypeBadge({ type }: { type: ProductType }) {
  return <Badge tone={PRODUCT_TYPE_TONES[type]}>{PRODUCT_TYPE_LABELS[type]}</Badge>;
}

export function ReviewStatusBadge({ status }: { status: ReviewStatus }) {
  return <Badge tone={REVIEW_STATUS_TONES[status]}>{REVIEW_STATUS_LABELS[status]}</Badge>;
}
