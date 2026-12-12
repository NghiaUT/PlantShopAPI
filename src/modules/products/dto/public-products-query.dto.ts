import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TransformBoolean } from '../../../common/decorators/transform-boolean.decorator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { CareLevel, LightRequirement, ProductType } from '../../../common/enums/database.enums';
import {
  PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_PRICE_MAX,
  PRODUCT_PRICE_MIN,
  ProductSortOption,
} from '../products.constants';

/**
 * Query DTO cho `GET /api/v1/products` (`T-111`, `FR-012`, `NFR-003`, `NFR-011`).
 *
 * Lưu ý (`NFR-003`): `isPetFriendly` là query boolean nên BẮT BUỘC dùng `@TransformBoolean()`,
 * tuyệt đối không dùng `@Type(() => Boolean)`.
 */
export class PublicProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    example: 'trau ba',
    maxLength: PRODUCT_NAME_MAX_LENGTH,
    description: 'Từ khóa tìm kiếm không dấu theo tên hoặc tên khoa học',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  @TransformString()
  q?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Lọc theo ID danh mục',
  })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    enum: ProductType,
    description: 'Lọc theo loại sản phẩm',
  })
  @IsOptional()
  @IsEnum(ProductType)
  productType?: ProductType;

  @ApiPropertyOptional({
    type: Number,
    example: 50000,
    description: 'Giá tối thiểu (VND)',
    minimum: PRODUCT_PRICE_MIN,
    maximum: PRODUCT_PRICE_MAX,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === undefined ? undefined : Number(value),
  )
  @IsInt()
  @Min(PRODUCT_PRICE_MIN)
  @Max(PRODUCT_PRICE_MAX)
  minPrice?: number;

  @ApiPropertyOptional({
    type: Number,
    example: 500000,
    description: 'Giá tối đa (VND)',
    minimum: PRODUCT_PRICE_MIN,
    maximum: PRODUCT_PRICE_MAX,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === '' || value === undefined ? undefined : Number(value),
  )
  @IsInt()
  @Min(PRODUCT_PRICE_MIN)
  @Max(PRODUCT_PRICE_MAX)
  maxPrice?: number;

  @ApiPropertyOptional({
    enum: LightRequirement,
    description: 'Lọc theo nhu cầu ánh sáng (khi dùng bộ lọc chăm sóc chỉ trả về PLANT)',
  })
  @IsOptional()
  @IsEnum(LightRequirement)
  lightRequirement?: LightRequirement;

  @ApiPropertyOptional({
    enum: CareLevel,
    description: 'Lọc theo mức độ chăm sóc (khi dùng bộ lọc chăm sóc chỉ trả về PLANT)',
  })
  @IsOptional()
  @IsEnum(CareLevel)
  careLevel?: CareLevel;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: 'Lọc cây an toàn cho thú cưng (khi dùng bộ lọc chăm sóc chỉ trả về PLANT)',
  })
  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  isPetFriendly?: boolean;

  @ApiPropertyOptional({
    enum: ProductSortOption,
    default: ProductSortOption.NEWEST,
    description: 'Thứ tự sắp xếp danh sách sản phẩm',
  })
  @IsOptional()
  @IsEnum(ProductSortOption)
  sort: ProductSortOption = ProductSortOption.NEWEST;
}
