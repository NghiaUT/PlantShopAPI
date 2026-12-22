import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { AdminReviewsQueryDto } from './dto/admin-reviews-query.dto';
import { AdminReviewListItemResponseDto, ReviewResponseDto } from './dto/review-response.dto';
import { UpdateReviewStatusDto } from './dto/update-review-status.dto';
import { ReviewsService } from './reviews.service';

/**
 * Admin Controller quản lý và ẩn/hiện đánh giá (`GET /api/v1/admin/reviews`,
 * `PATCH /api/v1/admin/reviews/:id/status`, `T-202`, `FR-026`, `BR-013`, `NFR-010`).
 *
 * Lưu ý:
 * - Bảo vệ bằng global `JwtAuthGuard` + `RolesGuard` với `@Roles(UserRole.ADMIN)` ở cấp class.
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` (`NFR-002`, `ADR-003`).
 */
@ApiTags('Admin Reviews')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/reviews')
export class AdminReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Get()
  @ApiOperation({ summary: 'Xem danh sách toàn bộ đánh giá cho Admin (lọc & phân trang)' })
  @ApiOkResponse({ type: AdminReviewListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query parameters không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @Query() query: AdminReviewsQueryDto,
  ): Promise<PaginatedResponseData<AdminReviewListItemResponseDto>> {
    return this.reviewsService.findAllAdmin(query);
  }

  @Patch(':id/status')
  @ApiOperation({ summary: 'Ẩn hoặc hiện đánh giá (idempotent khi đổi sang cùng trạng thái)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đánh giá' })
  @ApiOkResponse({ type: ReviewResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc dữ liệu không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy đánh giá (NOT_FOUND)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  updateStatus(
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateReviewStatusDto,
  ): Promise<ReviewResponseDto> {
    return this.reviewsService.updateStatusByAdmin(id, dto);
  }
}
