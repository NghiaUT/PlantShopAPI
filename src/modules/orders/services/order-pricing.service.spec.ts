import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES, type ErrorCode } from '../../../common/constants/error-codes';
import { ProductSize, ProductType } from '../../../common/enums/database.enums';
import { AppException } from '../../../common/exceptions/app.exception';
import { OrderPricingService, type OrderPricingItemInput } from './order-pricing.service';

function makeItem(overrides: Partial<OrderPricingItemInput> = {}): OrderPricingItemInput {
  return {
    unitPrice: 100_000,
    quantity: 1,
    productType: ProductType.PLANT,
    size: ProductSize.MEDIUM,
    ...overrides,
  };
}

function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: ErrorCode,
): AppException {
  let caught: unknown;
  try {
    fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

describe('OrderPricingService (T-113, BR-002..BR-007)', () => {
  const service = new OrderPricingService();

  describe('calculateSubtotal (BR-002, BR-005, ADR-004)', () => {
    it.each([
      {
        name: '1 dòng sản phẩm với quantity = 1',
        items: [makeItem({ unitPrice: 120_000, quantity: 1 })],
        expected: 120_000,
      },
      {
        name: '1 dòng sản phẩm với quantity > 1',
        items: [makeItem({ unitPrice: 150_000, quantity: 3 })],
        expected: 450_000,
      },
      {
        name: 'nhiều dòng sản phẩm thuộc cả 4 loại (PLANT, POT, SOIL_FERTILIZER, MEDICINE)',
        items: [
          makeItem({ unitPrice: 120_000, quantity: 2, productType: ProductType.PLANT }),
          makeItem({ unitPrice: 80_000, quantity: 1, productType: ProductType.POT }),
          makeItem({
            unitPrice: 45_000,
            quantity: 3,
            productType: ProductType.SOIL_FERTILIZER,
            size: null,
          }),
          makeItem({
            unitPrice: 35_000,
            quantity: 2,
            productType: ProductType.MEDICINE,
            size: null,
          }),
        ],
        expected: 525_000,
      },
      {
        name: 'đơn tối đa (20 dòng x 99 x 50.000.000đ) vượt int4 nhưng vẫn là safe integer (ADR-004)',
        items: Array.from({ length: 20 }, () => makeItem({ unitPrice: 50_000_000, quantity: 99 })),
        expected: 99_000_000_000,
      },
    ])('nên tính đúng subtotal: $name', ({ items, expected }) => {
      const result = service.calculateSubtotal(items);
      expect(result).toBe(expected);
      expect(Number.isSafeInteger(result)).toBe(true);
    });

    it('nên ném lỗi khi subtotal vượt quá Number.MAX_SAFE_INTEGER', () => {
      const items = [makeItem({ unitPrice: Number.MAX_SAFE_INTEGER, quantity: 2 })];
      expect(() => service.calculateSubtotal(items)).toThrow();
    });
  });

  describe('calculateShippingFee (test-plan.md §2.2, BR-003)', () => {
    it.each([
      {
        name: 'subtotal = 500.000đ (đúng ngưỡng) có PLANT LARGE -> miễn phí 0đ',
        items: [makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE })],
        subtotal: 500_000,
        expected: 0,
      },
      {
        name: 'subtotal = 750.000đ có 2 PLANT LARGE -> miễn phí 0đ',
        items: [
          makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE }),
          makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE }),
        ],
        subtotal: 750_000,
        expected: 0,
      },
      {
        name: 'subtotal = 499.999đ có PLANT SMALL -> phí cơ bản 30.000đ',
        items: [makeItem({ productType: ProductType.PLANT, size: ProductSize.SMALL })],
        subtotal: 499_999,
        expected: 30_000,
      },
      {
        name: 'subtotal = 300.000đ có PLANT MEDIUM + SOIL_FERTILIZER -> phí cơ bản 30.000đ',
        items: [
          makeItem({ productType: ProductType.PLANT, size: ProductSize.MEDIUM }),
          makeItem({ productType: ProductType.SOIL_FERTILIZER, size: null }),
        ],
        subtotal: 300_000,
        expected: 30_000,
      },
      {
        name: 'subtotal = 499.999đ có 1 PLANT LARGE -> 50.000đ',
        items: [makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE })],
        subtotal: 499_999,
        expected: 50_000,
      },
      {
        name: 'subtotal = 400.000đ có 2 dòng PLANT LARGE -> 50.000đ (phụ thu chỉ 1 lần)',
        items: [
          makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE }),
          makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE }),
        ],
        subtotal: 400_000,
        expected: 50_000,
      },
      {
        name: 'subtotal = 300.000đ có 1 dòng PLANT LARGE với quantity = 3 -> 50.000đ',
        items: [makeItem({ productType: ProductType.PLANT, size: ProductSize.LARGE, quantity: 3 })],
        subtotal: 300_000,
        expected: 50_000,
      },
      {
        name: 'subtotal = 300.000đ chỉ có POT cỡ LARGE -> 30.000đ (không phụ thu cho chậu)',
        items: [makeItem({ productType: ProductType.POT, size: ProductSize.LARGE })],
        subtotal: 300_000,
        expected: 30_000,
      },
      {
        name: 'subtotal = 300.000đ có POT LARGE + PLANT MEDIUM -> 30.000đ',
        items: [
          makeItem({ productType: ProductType.POT, size: ProductSize.LARGE }),
          makeItem({ productType: ProductType.PLANT, size: ProductSize.MEDIUM }),
        ],
        subtotal: 300_000,
        expected: 30_000,
      },
      {
        name: 'subtotal = 200.000đ chỉ có SOIL_FERTILIZER và MEDICINE (size = null) -> 30.000đ',
        items: [
          makeItem({ productType: ProductType.SOIL_FERTILIZER, size: null }),
          makeItem({ productType: ProductType.MEDICINE, size: null }),
        ],
        subtotal: 200_000,
        expected: 30_000,
      },
    ])('$name', ({ items, subtotal, expected }) => {
      expect(service.calculateShippingFee(items, subtotal)).toBe(expected);
    });
  });

  describe('calculateMaxUsedPoints & calculateEarnedPoints (BR-004, BR-006)', () => {
    it.each([
      { subtotal: 0, expected: 0 },
      { subtotal: 1_000, expected: 0 },
      { subtotal: 9_999, expected: 0 },
      { subtotal: 10_000, expected: 1 },
      { subtotal: 19_999, expected: 1 },
      { subtotal: 500_000, expected: 50 },
      { subtotal: 520_000, expected: 52 },
      { subtotal: 529_999, expected: 52 },
    ])('calculateMaxUsedPoints($subtotal) -> $expected', ({ subtotal, expected }) => {
      expect(service.calculateMaxUsedPoints(subtotal)).toBe(expected);
    });

    it.each([
      { subtotal: 0, discountAmount: 0, expected: 0 },
      { subtotal: 19_999, discountAmount: 0, expected: 0 },
      { subtotal: 20_000, discountAmount: 0, expected: 1 },
      { subtotal: 520_000, discountAmount: 50_000, expected: 23 },
      { subtotal: 499_000, discountAmount: 49_000, expected: 22 },
      { subtotal: 100_000, discountAmount: 10_000, expected: 4 },
    ])(
      'calculateEarnedPoints($subtotal, $discountAmount) -> $expected',
      ({ subtotal, discountAmount, expected }) => {
        expect(service.calculateEarnedPoints(subtotal, discountAmount)).toBe(expected);
      },
    );
  });

  describe('calculate — tổng hợp, hook Green Points & validation (BR-002..BR-007)', () => {
    it.each([
      {
        name: 'mặc định usedPoints = 0 và userGreenPoints = 0 cho luồng COD Phase 1-2 (PLANT MEDIUM)',
        input: {
          items: [makeItem({ unitPrice: 350_000, quantity: 1, size: ProductSize.MEDIUM })],
        },
        expected: {
          subtotal: 350_000,
          shippingFee: 30_000,
          maxUsedPoints: 35,
          usedPoints: 0,
          discountAmount: 0,
          totalAmount: 380_000,
          earnedPoints: 17,
        },
      },
      {
        name: 'COD Phase 1–2 có PLANT LARGE (earnedPoints không tính shippingFee)',
        input: {
          items: [makeItem({ unitPrice: 400_000, quantity: 1, size: ProductSize.LARGE })],
        },
        expected: {
          subtotal: 400_000,
          shippingFee: 50_000,
          maxUsedPoints: 40,
          usedPoints: 0,
          discountAmount: 0,
          totalAmount: 450_000,
          earnedPoints: 20,
        },
      },
      {
        name: 'ví dụ chuẩn PRD (BR-007, số dư vừa đủ): subtotal 520k, usedPoints 50, userGreenPoints 50',
        input: {
          items: [makeItem({ unitPrice: 520_000, quantity: 1 })],
          usedPoints: 50,
          userGreenPoints: 50,
        },
        expected: {
          subtotal: 520_000,
          shippingFee: 0,
          maxUsedPoints: 52,
          usedPoints: 50,
          discountAmount: 50_000,
          totalAmount: 470_000,
          earnedPoints: 23,
        },
      },
      {
        name: 'ví dụ chuẩn PRD (BR-007, số dư dư dả > maxUsedPoints): subtotal 520k, usedPoints 50, userGreenPoints 100',
        input: {
          items: [makeItem({ unitPrice: 520_000, quantity: 1 })],
          usedPoints: 50,
          userGreenPoints: 100,
        },
        expected: {
          subtotal: 520_000,
          shippingFee: 0,
          maxUsedPoints: 52,
          usedPoints: 50,
          discountAmount: 50_000,
          totalAmount: 470_000,
          earnedPoints: 23,
        },
      },
      {
        name: 'xét miễn phí ship (subtotal >= 500k) TRƯỚC khi trừ điểm thưởng (BR-003)',
        input: {
          items: [makeItem({ unitPrice: 500_000, quantity: 1, size: ProductSize.LARGE })],
          usedPoints: 50,
          userGreenPoints: 100,
        },
        expected: {
          subtotal: 500_000,
          shippingFee: 0,
          maxUsedPoints: 50,
          usedPoints: 50,
          discountAmount: 50_000,
          totalAmount: 450_000,
          earnedPoints: 22,
        },
      },
      {
        name: 'dùng tối đa điểm trên đơn dưới 500k có phụ thu cây lớn',
        input: {
          items: [makeItem({ unitPrice: 450_000, quantity: 1, size: ProductSize.LARGE })],
          usedPoints: 45,
          userGreenPoints: 45,
        },
        expected: {
          subtotal: 450_000,
          shippingFee: 50_000,
          maxUsedPoints: 45,
          usedPoints: 45,
          discountAmount: 45_000,
          totalAmount: 455_000,
          earnedPoints: 20,
        },
      },
      {
        name: 'usedPoints = 0 với userGreenPoints lớn hơn maxUsedPoints vẫn hợp lệ',
        input: {
          items: [makeItem({ unitPrice: 100_000, quantity: 1 })],
          usedPoints: 0,
          userGreenPoints: 200,
        },
        expected: {
          subtotal: 100_000,
          shippingFee: 30_000,
          maxUsedPoints: 10,
          usedPoints: 0,
          discountAmount: 0,
          totalAmount: 130_000,
          earnedPoints: 5,
        },
      },
    ])('nên tính đúng: $name', ({ input, expected }) => {
      expect(service.calculate(input)).toEqual(expected);
    });

    it.each([
      {
        name: 'usedPoints vượt maxUsedPoints (53 > 52) -> POINTS_EXCEED_LIMIT',
        input: {
          items: [makeItem({ unitPrice: 520_000, quantity: 1 })],
          usedPoints: 53,
          userGreenPoints: 100,
        },
        expectedErrorCode: ERROR_CODES.POINTS_EXCEED_LIMIT,
      },
      {
        name: 'subtotal < 10.000đ (maxUsedPoints = 0) nhưng dùng 1 điểm -> POINTS_EXCEED_LIMIT',
        input: {
          items: [makeItem({ unitPrice: 9_000, quantity: 1 })],
          usedPoints: 1,
          userGreenPoints: 10,
        },
        expectedErrorCode: ERROR_CODES.POINTS_EXCEED_LIMIT,
      },
      {
        name: 'usedPoints vượt số dư (50 > 49) -> POINTS_NOT_ENOUGH',
        input: {
          items: [makeItem({ unitPrice: 520_000, quantity: 1 })],
          usedPoints: 50,
          userGreenPoints: 49,
        },
        expectedErrorCode: ERROR_CODES.POINTS_NOT_ENOUGH,
      },
      {
        name: 'userGreenPoints = 0 nhưng dùng 5 điểm -> POINTS_NOT_ENOUGH',
        input: {
          items: [makeItem({ unitPrice: 100_000, quantity: 1 })],
          usedPoints: 5,
          userGreenPoints: 0,
        },
        expectedErrorCode: ERROR_CODES.POINTS_NOT_ENOUGH,
      },
      {
        name: 'vi phạm cả hai giới hạn -> ưu tiên POINTS_EXCEED_LIMIT',
        input: {
          items: [makeItem({ unitPrice: 100_000, quantity: 1 })],
          usedPoints: 15,
          userGreenPoints: 5,
        },
        expectedErrorCode: ERROR_CODES.POINTS_EXCEED_LIMIT,
      },
    ])('nên ném 400 $expectedErrorCode khi $name', ({ input, expectedErrorCode }) => {
      expectAppError(() => service.calculate(input), HttpStatus.BAD_REQUEST, expectedErrorCode);
    });

    it.each([
      {
        name: 'items rỗng',
        input: { items: [] },
      },
      {
        name: 'unitPrice = 0',
        input: { items: [makeItem({ unitPrice: 0 })] },
      },
      {
        name: 'unitPrice âm',
        input: { items: [makeItem({ unitPrice: -10_000 })] },
      },
      {
        name: 'unitPrice là số thập phân',
        input: { items: [makeItem({ unitPrice: 10_000.5 })] },
      },
      {
        name: 'unitPrice là NaN',
        input: { items: [makeItem({ unitPrice: Number.NaN })] },
      },
      {
        name: 'quantity = 0',
        input: { items: [makeItem({ quantity: 0 })] },
      },
      {
        name: 'quantity âm',
        input: { items: [makeItem({ quantity: -1 })] },
      },
      {
        name: 'quantity là số thập phân',
        input: { items: [makeItem({ quantity: 1.5 })] },
      },
      {
        name: 'quantity là Infinity',
        input: { items: [makeItem({ quantity: Number.POSITIVE_INFINITY })] },
      },
      {
        name: 'usedPoints âm',
        input: { items: [makeItem()], usedPoints: -1, userGreenPoints: 10 },
      },
      {
        name: 'usedPoints là số thập phân',
        input: { items: [makeItem()], usedPoints: 1.5, userGreenPoints: 10 },
      },
      {
        name: 'usedPoints là NaN',
        input: { items: [makeItem()], usedPoints: Number.NaN, userGreenPoints: 10 },
      },
      {
        name: 'userGreenPoints âm',
        input: { items: [makeItem()], usedPoints: 0, userGreenPoints: -1 },
      },
      {
        name: 'userGreenPoints là số thập phân',
        input: { items: [makeItem()], usedPoints: 0, userGreenPoints: 2.5 },
      },
      {
        name: 'userGreenPoints là Infinity',
        input: { items: [makeItem()], usedPoints: 0, userGreenPoints: Number.POSITIVE_INFINITY },
      },
    ])('nên ném 400 VALIDATION_ERROR khi $name', ({ input }) => {
      expectAppError(
        () => service.calculate(input),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });
  });
});
