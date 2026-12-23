import { HttpStatus, Injectable } from '@nestjs/common';
import { ProductSize, ProductType } from '../../../common/enums/database.enums';
import {
  BASE_SHIPPING_FEE,
  EARNED_POINTS_AMOUNT_DIVISOR,
  FREE_SHIPPING_SUBTOTAL_THRESHOLD,
  GREEN_POINT_VND_VALUE,
  LARGE_PLANT_SURCHARGE,
  MAX_POINTS_SUBTOTAL_DIVISOR,
} from '../orders.constants';
import { AppException } from '../../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../../common/constants/error-codes';
/**
 * Dữ liệu đầu vào tối thiểu của từng dòng sản phẩm để tính giá đơn hàng
 * (`T-113`, `BR-002`, `BR-003`).
 */
export interface OrderPricingItemInput {
  unitPrice: number;
  quantity: number;
  productType: ProductType;
  size: ProductSize | null;
}

/**
 * Đầu vào cho `OrderPricingService.calculate` (`BR-002`..`BR-007`).
 */
export interface OrderPricingInput {
  items: readonly OrderPricingItemInput[];
  /** Số điểm thưởng khách muốn tiêu (P1–P2 mặc định `0`; P3 `US-14` áp dụng). */
  usedPoints?: number;
  /** Số dư `users.green_points` hiện tại sau khi khóa `FOR UPDATE` (P1–P2 mặc định `0`). */
  userGreenPoints?: number;
}

/**
 * Kết quả tính toán tiền hàng, phí vận chuyển & điểm thưởng (`BR-002`..`BR-007`).
 */
export interface OrderPricingResult {
  subtotal: number;
  shippingFee: number;
  maxUsedPoints: number;
  usedPoints: number;
  discountAmount: number;
  totalAmount: number;
  earnedPoints: number;
}

/**
 * Pure Domain Service tính toán tiền đơn hàng, phí vận chuyển và điểm thưởng
 * (`T-113`, `BR-002`..`BR-007`, `ADR-004`, `ADR-008`, `docs/architecture/architecture.md` mục 4).
 *
 * Lưu ý: Tuyệt đối KHÔNG inject TypeORM `Repository` hay `DataSource` vào service này.
 */
@Injectable()
export class OrderPricingService {
  /**
   * Tính tổng tiền hàng `subtotal = SUM(unitPrice * quantity)` bằng số nguyên VND (`BR-002`, `BR-005`).
   */
  calculateSubtotal(items: readonly OrderPricingItemInput[]): number {
    const subtotal = items.reduce((total, item) => total + item.quantity * item.unitPrice, 0);
    if (!Number.isSafeInteger(subtotal)) throw new Error('Không phải số nguyên an toàn');
    return subtotal;
  }

  /**
   * Tính phí vận chuyển dựa trên `subtotal` TRƯỚC khi trừ điểm thưởng (`BR-003`).
   */
  calculateShippingFee(items: readonly OrderPricingItemInput[], subtotal: number): number {
    let shippingFee = 0;
    if (subtotal < FREE_SHIPPING_SUBTOTAL_THRESHOLD) {
      shippingFee += BASE_SHIPPING_FEE;
      if (
        items.some(
          (item) => item.productType === ProductType.PLANT && item.size === ProductSize.LARGE,
        )
      ) {
        shippingFee += LARGE_PLANT_SURCHARGE;
      }
    }
    return shippingFee;
  }

  /**
   * Tính hạn mức tiêu điểm tối đa cho đơn: `Math.floor(subtotal / 10000)` (`BR-004`).
   */
  calculateMaxUsedPoints(subtotal: number): number {
    return Math.floor(subtotal / MAX_POINTS_SUBTOTAL_DIVISOR);
  }

  /**
   * Tính số điểm tích lũy sau giảm giá (không gồm phí ship): `Math.floor((subtotal - discountAmount) / 20000)` (`BR-006`).
   */
  calculateEarnedPoints(subtotal: number, discountAmount: number): number {
    return Math.floor((subtotal - discountAmount) / EARNED_POINTS_AMOUNT_DIVISOR);
  }

  /**
   * Validate hạn mức điểm & tính toàn bộ giá trị tài chính cho một đơn hàng (`BR-002`..`BR-007`).
   */
  calculate(input: OrderPricingInput): OrderPricingResult {
    const usedPoints = input.usedPoints ?? 0;
    const userGreenPoints = input.userGreenPoints ?? 0;
    const items = input.items;

    if (items.length <= 0)
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Danh sách sản phẩm trong đơn hàng không được để trống',
      });

    if (
      !items.every(
        (item) =>
          Number.isSafeInteger(item.unitPrice) &&
          Number.isSafeInteger(item.quantity) &&
          item.quantity > 0 &&
          item.unitPrice > 0,
      )
    ) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Số lượng hoặc đơn giá sản phẩm không hợp lệ',
      });
    }

    if (!(
      Number.isSafeInteger(usedPoints) &&
      Number.isSafeInteger(userGreenPoints) &&
      usedPoints >= 0 &&
      userGreenPoints >= 0
    )) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Số điểm sử dụng hoặc số dư điểm tích lũy không hợp lệ',
      });
    }

    const subtotal = this.calculateSubtotal(items);
    const shippingFee = this.calculateShippingFee(items, subtotal);
    const maxUsedPoints = this.calculateMaxUsedPoints(subtotal);

    if (usedPoints > maxUsedPoints) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.POINTS_EXCEED_LIMIT,
        message: 'Số điểm sử dụng vượt quá giới hạn cho phép của đơn hàng',
      });
    }

    if (usedPoints > userGreenPoints) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.POINTS_NOT_ENOUGH,
        message: 'Số điểm tích lũy hiện tại không đủ',
      });
    }

    const discountAmount = usedPoints * GREEN_POINT_VND_VALUE;
    const totalAmount = subtotal - discountAmount + shippingFee;
    const earnedPoints = this.calculateEarnedPoints(subtotal, discountAmount);

    return {
      subtotal,
      shippingFee,
      maxUsedPoints,
      usedPoints,
      discountAmount,
      totalAmount,
      earnedPoints,
    };
  }
}
