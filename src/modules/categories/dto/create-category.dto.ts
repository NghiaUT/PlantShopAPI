import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';

/**
 * DTO tạo mới danh mục (`POST /api/v1/admin/categories`, `T-108`, `FR-010`, `BR-008`).
 *
 * Lưu ý:
 * - `slug` tự sinh từ `name` trong `CategoriesService`, KHÔNG nhận `slug` từ client
 *   (`ValidationPipe` với `forbidNonWhitelisted: true` sẽ chặn nếu client cố gửi `slug`).
 * - `isActive` nằm trong JSON body (không phải query string) nên dùng `@IsBoolean()` chuẩn.
 */
export class CreateCategoryDto {
  @ApiProperty({
    example: 'Cây Nội Thất',
    maxLength: 100,
    description: 'Tên danh mục (1-100 ký tự); hệ thống tự sinh slug kebab-case không dấu',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @TransformString()
  name: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description: 'Trạng thái hiển thị của danh mục (mặc định true)',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
