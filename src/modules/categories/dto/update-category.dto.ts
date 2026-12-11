import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';

/**
 * DTO cập nhật danh mục (`PATCH /api/v1/admin/categories/:id`, `T-108`, `FR-010`, `BR-008`).
 *
 * Lưu ý:
 * - `isActive` nằm trong JSON body nên không cần TransformBoolean
 * - Khi `name` được cung cấp, Service tự động sinh lại `slug` và kiểm tra trùng (`409 CATEGORY_SLUG_EXISTS`).
 * - Đặt `isActive = false` sẽ làm toàn bộ sản phẩm thuộc danh mục trở thành không khả dụng (`BR-001`).
 * - Không cho phép client tự gửi `slug` (bị chặn bởi `forbidNonWhitelisted: true`).
 */
export class UpdateCategoryDto {
  @ApiPropertyOptional({
    example: 'Cây Để Bàn',
    maxLength: 100,
    description: 'Tên danh mục mới (tự sinh lại slug khi thay đổi)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @TransformString()
  name?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Ẩn/hiện danh mục (`false` khiến toàn bộ sản phẩm thuộc danh mục không khả dụng)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
