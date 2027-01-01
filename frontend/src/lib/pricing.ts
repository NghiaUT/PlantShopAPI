import { ProductSize, ProductType } from '../types/api';

export const FREE_SHIPPING_SUBTOTAL_THRESHOLD = 500_000;
export const BASE_SHIPPING_FEE = 30_000;
export const LARGE_PLANT_SURCHARGE = 20_000;
export const GREEN_POINT_VND_VALUE = 1_000;
export const MAX_POINTS_SUBTOTAL_DIVISOR = 10_000;
export const EARNED_POINTS_AMOUNT_DIVISOR = 20_000;

export const VIETNAM_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

export interface PricingItemInput {
  unitPrice: number;
  quantity: number;
  productType: ProductType;
  size: ProductSize | null;
}

export interface OrderPricingPreview {
  subtotal: number;
  shippingFee: number;
  hasLargePlantSurcharge: boolean;
  maxUsedPoints: number;
  allowedMaxPoints: number;
  usedPoints: number;
  discountAmount: number;
  totalAmount: number;
  earnedPoints: number;
}

export function calculateOrderPricingPreview(
  items: readonly PricingItemInput[],
  requestedUsedPoints = 0,
  userGreenPoints = 0,
): OrderPricingPreview {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  let shippingFee = 0;
  let hasLargePlantSurcharge = false;
  if (items.length > 0 && subtotal < FREE_SHIPPING_SUBTOTAL_THRESHOLD) {
    shippingFee += BASE_SHIPPING_FEE;
    if (
      items.some(
        (item) => item.productType === ProductType.PLANT && item.size === ProductSize.LARGE,
      )
    ) {
      shippingFee += LARGE_PLANT_SURCHARGE;
      hasLargePlantSurcharge = true;
    }
  }

  const maxUsedPoints = Math.floor(subtotal / MAX_POINTS_SUBTOTAL_DIVISOR);
  const allowedMaxPoints = Math.max(0, Math.min(maxUsedPoints, Math.max(0, userGreenPoints)));
  const safeRequested = Number.isFinite(requestedUsedPoints) ? Math.floor(requestedUsedPoints) : 0;
  const usedPoints = Math.max(0, Math.min(safeRequested, allowedMaxPoints));
  const discountAmount = usedPoints * GREEN_POINT_VND_VALUE;
  const totalAmount = Math.max(0, subtotal - discountAmount + shippingFee);
  const earnedPoints = Math.floor(Math.max(0, subtotal - discountAmount) / EARNED_POINTS_AMOUNT_DIVISOR);

  return {
    subtotal,
    shippingFee,
    hasLargePlantSurcharge,
    maxUsedPoints,
    allowedMaxPoints,
    usedPoints,
    discountAmount,
    totalAmount,
    earnedPoints,
  };
}
