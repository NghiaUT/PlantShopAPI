import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { CreateReviewDto } from './dto/create-review.dto';
import { ReviewResponseDto } from './dto/review-response.dto';
import { ReviewsService } from './reviews.service';

/**
 * Customer Controller tạo đánh giá sản phẩm đã mua (`POST /api/v1/reviews`,
 * `T-202`, `FR-025`, `BR-012`, `BR-013`, `NFR-010`).
 *
 * Lưu ý:
 * - Chỉ `CUSTOMER` được phép truy cập (`ADMIN` bị chặn `403 FORBIDDEN`).
 * - Out-of-Scope V1: Không cung cấp endpoint sửa/xóa review của khách (`BR-012`).
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` (`NFR-002`, `ADR-003`).
 */
@ApiTags('Reviews')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('reviews')
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Post()
  @ApiOperation({ summary: 'Khách hàng tạo đánh giá cho sản phẩm trong đơn hàng đã giao' })
  @ApiCreatedResponse({ type: ReviewResponseDto })
  @ApiBadRequestResponse({
    description: 'Dữ liệu không hợp lệ hoặc gửi kèm trường cấm như productId (VALIDATION_ERROR)',
  })
  @ApiNotFoundResponse({
    description: 'orderItemId không tồn tại hoặc thuộc đơn của user khác (ORDER_ITEM_NOT_FOUND)',
  })
  @ApiConflictResponse({
    description:
      'Đơn hàng chưa ở trạng thái DELIVERED (ORDER_NOT_DELIVERED) hoặc đã đánh giá (REVIEW_ALREADY_EXISTS)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  create(
    @CurrentUser() currentUser: JwtUserPayload,
    @Body() dto: CreateReviewDto,
  ): Promise<ReviewResponseDto> {
    return this.reviewsService.create(currentUser.sub, dto);
  }
}
