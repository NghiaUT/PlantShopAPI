import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { ReviewTag } from '../../../common/enums/database.enums';
import {
  REVIEW_COMMENT_MAX_LENGTH,
  REVIEW_RATING_MAX,
  REVIEW_RATING_MIN,
  REVIEW_TAGS_MAX_ITEMS,
} from '../reviews.constants';

/**
 * DTO đầu vào cho `POST /api/v1/reviews` (`T-202`, `FR-025`, `BR-012`).
 *
 * Lưu ý: KHÔNG khai báo `productId` trong DTO này (global `ValidationPipe` với
 * `forbidNonWhitelisted: true` sẽ tự chặn; `productId` bắt buộc lấy trực tiếp
 * từ bản ghi `order_items` theo `BR-012`).
 */
export class CreateReviewDto {
  @ApiProperty({ format: 'uuid', description: 'UUID dòng sản phẩm trong đơn hàng đã giao' })
  @IsUUID()
  orderItemId: string;

  @ApiProperty({
    minimum: REVIEW_RATING_MIN,
    maximum: REVIEW_RATING_MAX,
    example: 5,
    description: 'Số sao đánh giá (số nguyên từ 1 đến 5)',
  })
  @IsInt()
  @Min(REVIEW_RATING_MIN)
  @Max(REVIEW_RATING_MAX)
  rating: number;

  @ApiPropertyOptional({
    enum: ReviewTag,
    isArray: true,
    maxItems: REVIEW_TAGS_MAX_ITEMS,
    uniqueItems: true,
    example: [ReviewTag.PACKAGING_SAFE, ReviewTag.HEALTHY_ROOTS],
    description: 'Tối đa 4 thẻ đánh giá không trùng lặp',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(REVIEW_TAGS_MAX_ITEMS)
  @ArrayUnique()
  @IsEnum(ReviewTag, { each: true })
  tags?: ReviewTag[];

  @ApiPropertyOptional({
    maxLength: REVIEW_COMMENT_MAX_LENGTH,
    example: 'Cây khỏe, đóng gói rất cẩn thận.',
    description: 'Nội dung nhận xét (tối đa 1000 ký tự)',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(REVIEW_COMMENT_MAX_LENGTH)
  comment?: string;
}
