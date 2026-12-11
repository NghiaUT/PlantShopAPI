import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
} from 'class-validator';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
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
 * DTO tạo mới sản phẩm (`POST /api/v1/admin/products`, `T-110`, `FR-015`, `BR-009`).
 *
 * Lưu ý quan trọng:
 * - KHÔNG khai báo `stock`: sản phẩm mới luôn có `stock = 0`; `ValidationPipe` (`forbidNonWhitelisted: true`)
 *   sẽ chặn nếu client cố gửi `stock`.
 * - KHÔNG gắn `@Matches` regex lên `imageKeys` tại DTO: lỗi định dạng hoặc file không tồn tại trên volume
 *   phải do `ProductsService` kiểm tra qua `UploadsService.productImageExists()` và trả `400 INVALID_IMAGE_KEY`
 *   (thay vì `400 VALIDATION_ERROR`).
 * - Ma trận trường theo `productType` (`BR-009`) được validate và chuẩn hóa (`null` cho trường không áp dụng)
 *   trong `validateAndNormalizeCreateAttributes()`.
 */
export class CreateProductDto {
  @ApiProperty({
    format: 'uuid',
    example: '20000000-0000-4000-8000-000000000001',
    description: 'UUID danh mục sản phẩm',
  })
  @IsUUID()
  categoryId: string;

  @ApiProperty({
    example: 'Cây Trầu Bà Lá Xẻ Monstera',
    maxLength: PRODUCT_NAME_MAX_LENGTH,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  @TransformString()
  name: string;

  @ApiProperty({
    example: 'Cây nội thất lá xẻ độc đáo, dễ thích nghi môi trường trong nhà.',
  })
  @IsString()
  @IsNotEmpty()
  @TransformString()
  @MaxLength(PRODUCT_DESCRIPTION_MAX_LENGTH)
  description: string;

  @ApiProperty({
    enum: ProductType,
    example: ProductType.PLANT,
  })
  @IsEnum(ProductType)
  productType: ProductType;

  @ApiProperty({
    example: 250000,
    minimum: PRODUCT_PRICE_MIN,
    maximum: PRODUCT_PRICE_MAX,
    description: 'Giá bán (số nguyên VND từ 1.000 đến 50.000.000)',
  })
  @IsInt()
  @Min(PRODUCT_PRICE_MIN)
  @Max(PRODUCT_PRICE_MAX)
  price: number;

  @ApiProperty({
    type: [String],
    minItems: PRODUCT_IMAGES_MIN,
    maxItems: PRODUCT_IMAGES_MAX,
    example: ['products/550e8400-e29b-41d4-a716-446655440000.jpg'],
    description:
      'Danh sách 1-10 image keys (không trùng trong 1 sản phẩm, thứ tự mảng là sort_order)',
  })
  @IsArray()
  @ArrayMinSize(PRODUCT_IMAGES_MIN)
  @ArrayMaxSize(PRODUCT_IMAGES_MAX)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  imageKeys: string[];

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Trạng thái hiển thị sản phẩm (mặc định true)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    enum: ProductSize,
    nullable: true,
    example: ProductSize.MEDIUM,
    description: 'Bắt buộc cho PLANT và POT; không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsEnum(ProductSize)
  size?: ProductSize | null;

  @ApiPropertyOptional({
    enum: SoilType,
    nullable: true,
    example: SoilType.WELL_DRAINING,
    description: 'Bắt buộc cho PLANT và SOIL_FERTILIZER; không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsEnum(SoilType)
  soilType?: SoilType | null;

  @ApiPropertyOptional({
    enum: LightRequirement,
    nullable: true,
    example: LightRequirement.MEDIUM_LIGHT,
    description: 'Bắt buộc cho PLANT; không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsEnum(LightRequirement)
  lightRequirement?: LightRequirement | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: WATERING_INTERVAL_MIN,
    maximum: WATERING_INTERVAL_MAX,
    example: 5,
    description: 'Bắt buộc cho PLANT (1-30 ngày); không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsInt()
  @Min(WATERING_INTERVAL_MIN)
  @Max(WATERING_INTERVAL_MAX)
  wateringIntervalDays?: number | null;

  @ApiPropertyOptional({
    enum: CareLevel,
    nullable: true,
    example: CareLevel.EASY,
    description: 'Bắt buộc cho PLANT; không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsEnum(CareLevel)
  careLevel?: CareLevel | null;

  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    example: false,
    description: 'Bắt buộc cho PLANT; không áp dụng cho loại khác',
  })
  @IsOptional()
  @IsBoolean()
  isPetFriendly?: boolean | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: SCIENTIFIC_NAME_MAX_LENGTH,
    example: 'Monstera deliciosa',
    description: 'Tùy chọn cho PLANT; không áp dụng cho loại khác',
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
    example: 'Nhựa cây có thể gây kích ứng nhẹ nếu thú cưng nhai phải lá.',
    description: 'Tùy chọn cho PLANT và MEDICINE; không áp dụng cho loại khác',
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
    example: ['Lau bụi lá định kỳ mỗi tuần', 'Tránh ánh nắng gắt buổi trưa'],
    description: 'Bắt buộc cho PLANT (0-20 mục); không áp dụng cho loại khác',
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
