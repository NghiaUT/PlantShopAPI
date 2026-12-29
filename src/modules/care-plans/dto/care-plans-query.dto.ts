import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { TransformBoolean } from '../../../common/decorators/transform-boolean.decorator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * Query DTO cho `GET /api/v1/care-plans` (`FR-034`, `api-specification.md` #53).
 *
 * Bắt buộc dùng `@TransformBoolean()` cho `isActive` (`NFR-003`). Mặc định `isActive = true`.
 */
export class CarePlansQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: 'Lọc theo trạng thái đang theo dõi (mặc định true)',
  })
  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  isActive: boolean = true;
}
