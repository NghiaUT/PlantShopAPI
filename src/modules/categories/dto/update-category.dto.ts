import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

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
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  name?: string;

  @ApiPropertyOptional({
    example: false,
    description: 'Ẩn/hiện danh mục (`false` khiến toàn bộ sản phẩm thuộc danh mục không khả dụng)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
