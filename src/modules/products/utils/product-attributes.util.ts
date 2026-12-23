import { HttpStatus } from '@nestjs/common';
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
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { normalizeVietnameseText } from '../../../common/utils/vietnamese-text.util';

/**
 * Tập thuộc tính đặc thù theo `productType` đã được chuẩn hóa (`BR-009`).
 */
export interface NormalizedProductAttributes {
  size: ProductSize | null;
  soilType: SoilType | null;
  lightRequirement: LightRequirement | null;
  wateringIntervalDays: number | null;
  careLevel: CareLevel | null;
  isPetFriendly: boolean | null;
  scientificName: string | null;
  toxicityNote: string | null;
  careTips: string[] | null;
}

export type PartialNormalizedProductAttributes = Partial<NormalizedProductAttributes>;

/**
 * Các fields bắt buộc và không bắt buộc của Products
 */
const requiredFields: Record<ProductType, readonly (keyof NormalizedProductAttributes)[]> = {
  [ProductType.PLANT]: [
    'size',
    'soilType',
    'lightRequirement',
    'wateringIntervalDays',
    'careLevel',
    'isPetFriendly',
    'careTips',
  ],
  [ProductType.POT]: ['size'],
  [ProductType.SOIL_FERTILIZER]: ['soilType'],
  [ProductType.MEDICINE]: [],
};

const optionalFields: Record<ProductType, readonly (keyof NormalizedProductAttributes)[]> = {
  [ProductType.PLANT]: ['scientificName', 'toxicityNote'],
  [ProductType.POT]: [],
  [ProductType.SOIL_FERTILIZER]: [],
  [ProductType.MEDICINE]: ['toxicityNote'],
};

/**
 * Validate ma trận trường bắt buộc/tùy chọn/bỏ qua khi TẠO mới sản phẩm (`T-110`, `FR-015`, `BR-009`).
 */
export function validateAndNormalizeCreateAttributes(
  dto: CreateProductDto,
): NormalizedProductAttributes {
  switch (dto.productType) {
    case ProductType.PLANT: {
      validateRequiredFields(dto, requiredFields[ProductType.PLANT]);
      const normalizedAttrs = createAttributes(dto);

      return {
        size: normalizedAttrs.size,
        soilType: normalizedAttrs.soilType,
        lightRequirement: normalizedAttrs.lightRequirement,
        wateringIntervalDays: normalizedAttrs.wateringIntervalDays,
        careLevel: normalizedAttrs.careLevel,
        isPetFriendly: normalizedAttrs.isPetFriendly,
        careTips: normalizedAttrs.careTips,
        scientificName: normalizeOptionalString(normalizedAttrs.scientificName),
        toxicityNote: normalizeOptionalString(normalizedAttrs.toxicityNote),
      };
    }
    case ProductType.POT: {
      validateRequiredFields(dto, ['size']);
      return {
        ...createAttributes(),
        size: dto.size ?? null,
      };
    }
    case ProductType.SOIL_FERTILIZER: {
      validateRequiredFields(dto, ['soilType']);
      return {
        ...createAttributes(),
        soilType: dto.soilType ?? null,
      };
    }
    case ProductType.MEDICINE:
      return {
        ...createAttributes(),
        toxicityNote: normalizeOptionalString(dto.toxicityNote),
      };
    default:
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Loại sản phẩm không được hỗ trợ',
        details: [{ field: 'productType', message: 'Loại sản phẩm không được hỗ trợ' }],
      });
  }
}

/**
 * Helper hỗ trợ tạo một object NormalizedProductAttributes.
 * Nếu không truyền dto vào thì trả về một object với attr null.
 */
function createAttributes(dto?: CreateProductDto): NormalizedProductAttributes {
  return {
    size: dto?.size ?? null,
    soilType: dto?.soilType ?? null,
    lightRequirement: dto?.lightRequirement ?? null,
    wateringIntervalDays: dto?.wateringIntervalDays ?? null,
    careLevel: dto?.careLevel ?? null,
    isPetFriendly: dto?.isPetFriendly ?? null,
    scientificName: dto?.scientificName ?? null,
    toxicityNote: dto?.toxicityNote ?? null,
    careTips: dto?.careTips ?? null,
  };
}

/**
 * Hàm helper hỗ trợ validate các field cần thiết cho object.
 */
function validateRequiredFields(
  attrs: CreateProductDto,
  fields: readonly (keyof NormalizedProductAttributes)[],
) {
  const errors = fields
    .filter((field) => {
      const value = attrs?.[field];

      if (field === 'careTips') {
        return !Array.isArray(value);
      }

      return value === undefined || value === null;
    })
    .map((field) => ({
      field,
      message: `Trường ${field} là bắt buộc`,
    }));

  if (errors.length > 0) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: ERROR_CODES.VALIDATION_ERROR,
      message: 'Dữ liệu thuộc tính sản phẩm không hợp lệ khi tạo mới',
      details: errors,
    });
  }
}

/**
 * Helper hỗ trợ normalize các string `toxicityNote` và `scientificName`.
 */
function normalizeOptionalString(value?: string | null): string | null {
  return value?.trim() || null;
}

/**
 * Validate ma trận trường khi CẬP NHẬT sản phẩm theo `productType` hiện tại (`T-110`, `FR-015`, `BR-009`).
 */
export function validateAndNormalizeUpdateAttributes(
  productType: ProductType,
  dto: UpdateProductDto,
): PartialNormalizedProductAttributes {
  const result: Record<string, unknown> = {};
  const errors: { field: string; message: string }[] = [];

  const applicableFields = [...requiredFields[productType], ...optionalFields[productType]];
  for (const field of applicableFields) {
    const value = dto?.[field];

    // Không xử lý field không được gửi (kể cả field yêu cầu)
    if (value === undefined) continue;

    // Field đã gửi là bắt buộc thì không được null
    if (requiredFields[productType].includes(field) && value === null) {
      errors.push({
        field,
        message: `Trường ${field} không được để trống (null)`,
      });
      continue;
    }

    result[field] =
      optionalFields[productType].includes(field) && typeof value === 'string'
        ? normalizeOptionalString(value)
        : value;
  }

  // Gom lỗi nếu có và ném:
  if (errors.length > 0) {
    throw new AppException({
      statusCode: HttpStatus.BAD_REQUEST,
      errorCode: ERROR_CODES.VALIDATION_ERROR,
      message: 'Dữ liệu thuộc tính sản phẩm không hợp lệ khi cập nhật',
      details: errors,
    });
  }

  return result;
}

/**
 * Sinh chuỗi `search_text` không dấu phục vụ tìm kiếm `ILIKE` (`T-110`, `NFR-011`, `ADR-012`).
 */
export function buildProductSearchText(name: string, scientificName?: string | null): string {
  const parts = [name, scientificName?.trim()].filter(Boolean);
  return normalizeVietnameseText(parts.join(' '));
}
