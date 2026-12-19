import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { ReviewStatus } from '../../../common/enums/database.enums';

/**
 * DTO đầu vào cho `PATCH /api/v1/admin/reviews/:id/status` (`T-202`, `FR-026`, `BR-013`).
 */
export class UpdateReviewStatusDto {
  @ApiProperty({
    enum: ReviewStatus,
    example: ReviewStatus.HIDDEN,
    description: 'Trạng thái hiển thị mới của đánh giá (VISIBLE | HIDDEN)',
  })
  @IsEnum(ReviewStatus)
  status: ReviewStatus;
}
