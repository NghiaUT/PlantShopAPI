import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { TransformBoolean } from '../../../common/decorators/transform-boolean.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ProductType } from '../../../common/enums/database.enums';
import { PRODUCT_NAME_MAX_LENGTH } from '../products.constants';
import { TransformString } from '../../../common/decorators/transform-string.decorator';

/**
 * Query DTO cho `GET /api/v1/admin/products` (`T-110`, `FR-015`, `NFR-003`, `NFR-011`).
 *
 * Lưu ý (`NFR-003`): `isActive` là query boolean nên BẮT BUỘC dùng `@TransformBoolean()`,
 * tuyệt đối không dùng `@Type(() => Boolean)`.
 */
export class AdminProductsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: 'Lọc theo trạng thái hiển thị của sản phẩm',
  })
  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  isActive?: boolean;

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
    example: 'monstera',
    maxLength: PRODUCT_NAME_MAX_LENGTH,
    description: 'Từ khóa tìm kiếm không dấu theo tên hoặc tên khoa học',
  })
  @IsOptional()
  @IsString()
  @MaxLength(PRODUCT_NAME_MAX_LENGTH)
  @TransformString()
  q?: string;
}
