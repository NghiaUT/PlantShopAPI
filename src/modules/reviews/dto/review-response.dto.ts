import { ApiProperty } from '@nestjs/swagger';
import { ReviewStatus, ReviewTag } from '../../../common/enums/database.enums';
import {
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
} from '../reviews.constants';

/**
 * Thông tin người đánh giá hiển thị ra ngoài (`T-202`, `BR-014`, `NFR-004`).
 *
 * Lưu ý: Chỉ lộ `fullName`, tuyệt đối không chứa `email` hoặc dữ liệu nhạy cảm.
 */
export class PublicReviewAuthorResponseDto {
  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName: string;
}

/**
 * Phần tử đánh giá công khai cho `GET /api/v1/products/:id/reviews` (`T-202`, `FR-024`, `BR-014`).
 */
export class PublicReviewItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  productId: string;

  @ApiProperty({ minimum: REVIEW_RATING_MIN, maximum: REVIEW_RATING_MAX, example: 5 })
  rating: number;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: REVIEW_COMMENT_MAX_LENGTH,
    example: 'Cây khỏe, đóng gói rất cẩn thận.',
  })
  comment: string | null;

  @ApiProperty({
    enum: ReviewTag,
    isArray: true,
    example: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
  })
  tags: ReviewTag[];

  @ApiProperty({ type: () => PublicReviewAuthorResponseDto })
  author: PublicReviewAuthorResponseDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

/**
 * DTO phản hồi chi tiết review cho `POST /api/v1/reviews` (`201`) và
 * `PATCH /api/v1/admin/reviews/:id/status` (`200`) (`T-202`, `FR-025`, `FR-026`).
 */
export class ReviewResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ format: 'uuid' })
  productId: string;

  @ApiProperty({ format: 'uuid' })
  orderItemId: string;

  @ApiProperty({ minimum: REVIEW_RATING_MIN, maximum: REVIEW_RATING_MAX, example: 5 })
  rating: number;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: REVIEW_COMMENT_MAX_LENGTH,
    example: 'Cây khỏe, đóng gói rất cẩn thận.',
  })
  comment: string | null;

  @ApiProperty({
    enum: ReviewTag,
    isArray: true,
    example: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
  })
  tags: ReviewTag[];

  @ApiProperty({ enum: ReviewStatus, example: ReviewStatus.VISIBLE })
  status: ReviewStatus;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

/**
 * Phần tử danh sách review cho Admin (`GET /api/v1/admin/reviews`, `T-202`, `FR-026`).
 */
export class AdminReviewListItemResponseDto extends ReviewResponseDto {
  @ApiProperty({ type: () => PublicReviewAuthorResponseDto })
  author: PublicReviewAuthorResponseDto;
}
