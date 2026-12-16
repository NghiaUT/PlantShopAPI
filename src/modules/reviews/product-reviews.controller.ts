import { Controller, Get, Param, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { PublicReviewItemResponseDto } from './dto/review-response.dto';
import { ReviewsService } from './reviews.service';

/**
 * Public Controller xem danh sách đánh giá sản phẩm (`GET /api/v1/products/:id/reviews`,
 * `T-202`, `FR-024`, `BR-001`, `BR-014`).
 *
 * Lưu ý: KHÔNG gắn `ThrottlerGuard` (`NFR-002`, `ADR-003`).
 */
@ApiTags('Reviews')
@Controller('products')
export class ProductReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Public()
  @Get(':id/reviews')
  @ApiOperation({ summary: 'Xem danh sách đánh giá công khai (VISIBLE) của sản phẩm khả dụng' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID sản phẩm' })
  @ApiOkResponse({ type: PublicReviewItemResponseDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'UUID hoặc query phân trang không hợp lệ (VALIDATION_ERROR)',
  })
  @ApiNotFoundResponse({ description: 'Sản phẩm không tồn tại hoặc không khả dụng (NOT_FOUND)' })
  findProductReviews(
    @Param('id', AppParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<PublicReviewItemResponseDto>> {
    return this.reviewsService.findPublicByProduct(id, query);
  }
}
