import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  SoilType,
} from '../../../common/enums/database.enums';
import {
  CARE_TIP_MAX_LENGTH,
  CARE_TIPS_MAX_ITEMS,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_IMAGES_MAX,
  PRODUCT_IMAGES_MIN,
  PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_PRICE_MAX,
  PRODUCT_PRICE_MIN,
  SCIENTIFIC_NAME_MAX_LENGTH,
  TOXICITY_NOTE_MAX_LENGTH,
  WATERING_INTERVAL_MAX,
  WATERING_INTERVAL_MIN,
} from '../products.constants';
import { TransformString } from '../../../common/decorators/transform-string.decorator';

/**
 * DTO cập nhật sản phẩm (`PATCH /api/v1/admin/products/:id`, `T-110`, `FR-015`, `BR-009`).
 *
 * Lưu ý bảo vệ dữ liệu:
 * - Tuyệt đối KHÔNG khai báo `stock` và `productType` để `ValidationPipe` (`forbidNonWhitelisted: true`)
 *   trả `400 VALIDATION_ERROR` nếu client cố gửi lên.
 * - Các trường cốt lõi không nullable (`categoryId`, `name`, `description`, `price`, `isActive`, `imageKeys`)
 *   dùng `@ValidateIf((_obj, value) => value !== undefined)` để chặn hành vi gửi `null` (khác `@IsOptional()`).
 * - Các trường theo ma trận `productType` dùng `@IsOptional()` để `null` đi qua tới `validateAndNormalizeUpdateAttributes()`,
 *   nơi service sẽ từ chối `null` nếu trường đó là bắt buộc của `productType` hiện tại (`BR-009`).
 */
export class UpdateProductDto {
  @ApiPropertyOptional({
    format: 'uuid',
    example: '20000000-0000-4000-8000-000000000001',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    example: 'Cây Trầu Bà Lá Xẻ Monstera',
    maxLength: PRODUCT_NAME_MAX_LENGTH,
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  @TransformString()
  name?: string;

  @ApiPropertyOptional({
    example: 'Mô tả sản phẩm mới.',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @TransformString()
  @MaxLength(PRODUCT_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @ApiPropertyOptional({
    example: 280000,
    minimum: PRODUCT_PRICE_MIN,
    maximum: PRODUCT_PRICE_MAX,
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsInt()
  @Min(PRODUCT_PRICE_MIN)
  @Max(PRODUCT_PRICE_MAX)
  price?: number;

  @ApiPropertyOptional({
    example: false,
    description: 'Ẩn/hiện sản phẩm (`false` để ẩn thay vì xóa cứng)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    type: [String],
    minItems: PRODUCT_IMAGES_MIN,
    maxItems: PRODUCT_IMAGES_MAX,
    description: 'Nếu truyền lên sẽ thay thế toàn bộ danh sách ảnh hiện có của sản phẩm',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMinSize(PRODUCT_IMAGES_MIN)
  @ArrayMaxSize(PRODUCT_IMAGES_MAX)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  imageKeys?: string[];

  @ApiPropertyOptional({ enum: ProductSize, nullable: true })
  @IsOptional()
  @IsEnum(ProductSize)
  size?: ProductSize | null;

  @ApiPropertyOptional({ enum: SoilType, nullable: true })
  @IsOptional()
  @IsEnum(SoilType)
  soilType?: SoilType | null;

  @ApiPropertyOptional({ enum: LightRequirement, nullable: true })
  @IsOptional()
  @IsEnum(LightRequirement)
  lightRequirement?: LightRequirement | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: WATERING_INTERVAL_MIN,
    maximum: WATERING_INTERVAL_MAX,
  })
  @IsOptional()
  @IsInt()
  @Min(WATERING_INTERVAL_MIN)
  @Max(WATERING_INTERVAL_MAX)
  wateringIntervalDays?: number | null;

  @ApiPropertyOptional({ enum: CareLevel, nullable: true })
  @IsOptional()
  @IsEnum(CareLevel)
  careLevel?: CareLevel | null;

  @ApiPropertyOptional({ type: Boolean, nullable: true })
  @IsOptional()
  @IsBoolean()
  isPetFriendly?: boolean | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: SCIENTIFIC_NAME_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(SCIENTIFIC_NAME_MAX_LENGTH)
  @TransformString()
  scientificName?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: TOXICITY_NOTE_MAX_LENGTH,
  })
  @IsOptional()
  @IsString()
  @MaxLength(TOXICITY_NOTE_MAX_LENGTH)
  @TransformString()
  toxicityNote?: string | null;

  @ApiPropertyOptional({
    type: [String],
    nullable: true,
    maxItems: CARE_TIPS_MAX_ITEMS,
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(CARE_TIPS_MAX_ITEMS)
  @TransformString()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(CARE_TIP_MAX_LENGTH, { each: true })
  careTips?: string[] | null;
}
