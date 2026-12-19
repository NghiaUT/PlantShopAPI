import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ReviewStatus } from '../../../common/enums/database.enums';

/**
 * Query DTO cho `GET /api/v1/admin/reviews` (`T-202`, `FR-026`, `api-specification.md` #35).
 */
export class AdminReviewsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ReviewStatus,
    description: 'Lọc theo trạng thái hiển thị của review',
  })
  @IsOptional()
  @IsEnum(ReviewStatus)
  status?: ReviewStatus;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Lọc theo UUID sản phẩm',
  })
  @IsOptional()
  @IsUUID()
  productId?: string;
}
