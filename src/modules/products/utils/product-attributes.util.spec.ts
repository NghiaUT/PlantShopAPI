import { HttpStatus } from '@nestjs/common';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
} from '../../../common/enums/database.enums';
import { AppException } from '../../../common/exceptions/app.exception';
import { CreateProductDto } from '../dto/create-product.dto';
import { UpdateProductDto } from '../dto/update-product.dto';
import {
  buildProductSearchText,
  validateAndNormalizeCreateAttributes,
  validateAndNormalizeUpdateAttributes,
} from './product-attributes.util';

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

function createBaseProductDto(overrides: Partial<CreateProductDto> = {}): CreateProductDto {
  return {
    categoryId: '20000000-0000-4000-8000-000000000001',
    name: 'Cây Trầu Bà Lá Xẻ',
    description: 'Cây nội thất dễ trồng.',
    productType: ProductType.PLANT,
    price: 250_000,
    imageKeys: ['products/550e8400-e29b-41d4-a716-446655440000.jpg'],
    size: ProductSize.MEDIUM,
    soilType: SoilType.WELL_DRAINING,
    lightRequirement: LightRequirement.MEDIUM_LIGHT,
    wateringIntervalDays: 5,
    careLevel: CareLevel.EASY,
    isPetFriendly: false,
    careTips: ['Lau lá hàng tuần'],
    ...overrides,
  };
}

describe('product-attributes.util (T-110)', () => {
  describe('validateAndNormalizeCreateAttributes', () => {
    it('nên chấp nhận đủ trường bắt buộc của PLANT và chuẩn hóa scientificName/toxicityNote tùy chọn (BR-009)', () => {
      const dto = createBaseProductDto({
        scientificName: '  Monstera deliciosa  ',
        toxicityNote: '  Nhựa gây kích ứng nhẹ  ',
      });

      const result = validateAndNormalizeCreateAttributes(dto);

      expect(result).toEqual({
        size: ProductSize.MEDIUM,
        soilType: SoilType.WELL_DRAINING,
        lightRequirement: LightRequirement.MEDIUM_LIGHT,
        wateringIntervalDays: 5,
        careLevel: CareLevel.EASY,
        isPetFriendly: false,
        scientificName: 'Monstera deliciosa',
        toxicityNote: 'Nhựa gây kích ứng nhẹ',
        careTips: ['Lau lá hàng tuần'],
      });
    });

    it('nên chấp nhận PLANT với careTips rỗng (0-20 mục) và scientificName/toxicityNote rỗng hoặc null -> null', () => {
      const dto = createBaseProductDto({
        careTips: [],
        scientificName: '   ',
        toxicityNote: null,
      });

      const result = validateAndNormalizeCreateAttributes(dto);

      expect(result.careTips).toEqual([]);
      expect(result.scientificName).toBeNull();
      expect(result.toxicityNote).toBeNull();
    });

    it.each([
      'size',
      'soilType',
      'lightRequirement',
      'wateringIntervalDays',
      'careLevel',
      'isPetFriendly',
      'careTips',
    ] as const)(
      'nên ném 400 VALIDATION_ERROR khi PLANT thiếu %s (BR-009)',
      async (missingField) => {
        const dto = createBaseProductDto({ [missingField]: undefined });

        const error = await expectAppError(
          () => validateAndNormalizeCreateAttributes(dto),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        expect(error.details).toEqual([
          { field: missingField, message: `Trường ${missingField} là bắt buộc` },
        ]);
      },
    );

    it('nên chấp nhận POT với size bắt buộc và ép mọi trường không áp dụng về null kể cả khi client gửi lên (BR-009)', () => {
      const dto = createBaseProductDto({
        productType: ProductType.POT,
        size: ProductSize.LARGE,
        soilType: SoilType.STANDARD,
        lightRequirement: LightRequirement.BRIGHT_LIGHT,
        wateringIntervalDays: 3,
        careLevel: CareLevel.HARD,
        isPetFriendly: true,
        scientificName: 'Ficus',
        toxicityNote: 'Ignored',
        careTips: ['Ignored'],
      });

      const result = validateAndNormalizeCreateAttributes(dto);

      expect(result).toEqual({
        size: ProductSize.LARGE,
        soilType: null,
        lightRequirement: null,
        wateringIntervalDays: null,
        careLevel: null,
        isPetFriendly: null,
        scientificName: null,
        toxicityNote: null,
        careTips: null,
      });
    });

    it('nên ném 400 VALIDATION_ERROR khi POT thiếu size', async () => {
      const dto = createBaseProductDto({
        productType: ProductType.POT,
        size: undefined,
      });

      await expectAppError(
        () => validateAndNormalizeCreateAttributes(dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên chấp nhận SOIL_FERTILIZER với soilType bắt buộc và ép các trường không áp dụng về null (BR-009)', () => {
      const dto = createBaseProductDto({
        productType: ProductType.SOIL_FERTILIZER,
        size: ProductSize.SMALL,
        soilType: SoilType.MOISTURE_RETAINING,
        toxicityNote: 'Ignored',
      });

      const result = validateAndNormalizeCreateAttributes(dto);

      expect(result).toEqual({
        size: null,
        soilType: SoilType.MOISTURE_RETAINING,
        lightRequirement: null,
        wateringIntervalDays: null,
        careLevel: null,
        isPetFriendly: null,
        scientificName: null,
        toxicityNote: null,
        careTips: null,
      });
    });

    it('nên ném 400 VALIDATION_ERROR khi SOIL_FERTILIZER thiếu soilType', async () => {
      const dto = createBaseProductDto({
        productType: ProductType.SOIL_FERTILIZER,
        soilType: undefined,
      });

      await expectAppError(
        () => validateAndNormalizeCreateAttributes(dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên chấp nhận MEDICINE với toxicityNote tùy chọn và ép các trường không áp dụng về null (BR-009)', () => {
      const withNote = validateAndNormalizeCreateAttributes(
        createBaseProductDto({
          productType: ProductType.MEDICINE,
          size: ProductSize.SMALL,
          soilType: SoilType.STANDARD,
          toxicityNote: '  Tránh xa tầm tay trẻ em  ',
        }),
      );
      expect(withNote).toEqual({
        size: null,
        soilType: null,
        lightRequirement: null,
        wateringIntervalDays: null,
        careLevel: null,
        isPetFriendly: null,
        scientificName: null,
        toxicityNote: 'Tránh xa tầm tay trẻ em',
        careTips: null,
      });

      const withoutNote = validateAndNormalizeCreateAttributes(
        createBaseProductDto({
          productType: ProductType.MEDICINE,
          toxicityNote: '   ',
        }),
      );
      expect(withoutNote.toxicityNote).toBeNull();
    });

    it('nên ném 400 VALIDATION_ERROR khi productType không hợp lệ', async () => {
      const dto = createBaseProductDto({
        productType: 'UNKNOWN_TYPE' as ProductType,
      });

      await expectAppError(
        () => validateAndNormalizeCreateAttributes(dto),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });
  });

  describe('validateAndNormalizeUpdateAttributes', () => {
    it.each([
      { productType: ProductType.PLANT, field: 'size' as const },
      { productType: ProductType.PLANT, field: 'soilType' as const },
      { productType: ProductType.PLANT, field: 'lightRequirement' as const },
      { productType: ProductType.PLANT, field: 'wateringIntervalDays' as const },
      { productType: ProductType.PLANT, field: 'careLevel' as const },
      { productType: ProductType.PLANT, field: 'isPetFriendly' as const },
      { productType: ProductType.PLANT, field: 'careTips' as const },
      { productType: ProductType.POT, field: 'size' as const },
      { productType: ProductType.SOIL_FERTILIZER, field: 'soilType' as const },
    ])(
      'nên từ chối null (400 VALIDATION_ERROR) khi cập nhật trường bắt buộc $field cho $productType (BR-009)',
      async ({ productType, field }) => {
        const dto: UpdateProductDto = { [field]: null };

        const error = await expectAppError(
          () => validateAndNormalizeUpdateAttributes(productType, dto),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
        expect(error.details).toEqual([
          { field, message: `Trường ${field} không được để trống (null)` },
        ]);
      },
    );

    it('nên cho phép gửi null hoặc chuỗi trắng để xóa trường tùy chọn (scientificName của PLANT, toxicityNote của PLANT/MEDICINE)', () => {
      expect(
        validateAndNormalizeUpdateAttributes(ProductType.PLANT, {
          scientificName: null,
          toxicityNote: '   ',
        }),
      ).toEqual({
        scientificName: null,
        toxicityNote: null,
      });

      expect(
        validateAndNormalizeUpdateAttributes(ProductType.MEDICINE, {
          toxicityNote: null,
        }),
      ).toEqual({
        toxicityNote: null,
      });
    });

    it('nên chỉ trả về các trường hợp lệ được gửi và bỏ qua trường không áp dụng cho productType hiện tại', () => {
      expect(
        validateAndNormalizeUpdateAttributes(ProductType.POT, {
          size: ProductSize.LARGE,
          soilType: SoilType.STANDARD,
          lightRequirement: LightRequirement.LOW_LIGHT,
          toxicityNote: 'Ignored',
        }),
      ).toEqual({
        size: ProductSize.LARGE,
      });

      expect(
        validateAndNormalizeUpdateAttributes(ProductType.MEDICINE, {
          size: null,
          toxicityNote: '  Mới  ',
        }),
      ).toEqual({
        toxicityNote: 'Mới',
      });
    });
  });

  describe('buildProductSearchText', () => {
    it.each([
      {
        name: 'ghép name và scientificName, bỏ dấu tiếng Việt và chuyển đ/Đ thành d (NFR-011, ADR-012)',
        productName: 'Đuôi Công Tím',
        scientificName: 'Calathea makoyana',
        expected: 'duoi cong tim calathea makoyana',
      },
      {
        name: 'chỉ chuẩn hóa name khi scientificName là null',
        productName: '  Đất   Trồng   Sạch  ',
        scientificName: null,
        expected: 'dat trong sach',
      },
      {
        name: 'chỉ chuẩn hóa name khi scientificName là undefined hoặc chuỗi trắng',
        productName: 'Cây Lưỡi Hổ',
        scientificName: '   ',
        expected: 'cay luoi ho',
      },
    ])('nên $name', ({ productName, scientificName, expected }) => {
      expect(buildProductSearchText(productName, scientificName)).toBe(expected);
    });
  });
});
