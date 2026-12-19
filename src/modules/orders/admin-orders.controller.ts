import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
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
import { AdminOrdersQueryDto } from './dto/admin-orders-query.dto';
import { OrderDetailResponseDto, OrderListItemResponseDto } from './dto/order-response.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrdersService } from './orders.service';

/**
 * Admin Controller quản lý đơn hàng (`GET /api/v1/admin/orders`, `GET /api/v1/admin/orders/:id`,
 * `PATCH /api/v1/admin/orders/:id/status`, `PATCH /api/v1/admin/orders/:id/confirm-refund`,
 * `T-115`, `T-206`, `FR-019`, `FR-020`, `BR-020`..`BR-022`).
 *
 * Lưu ý:
 * - Bảo vệ bằng global `JwtAuthGuard` + `RolesGuard` với `@Roles(UserRole.ADMIN)` ở cấp class.
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` để tránh gây nhiễu test concurrency (`IT-03`, `NFR-002`, `ADR-003`).
 */
@ApiTags('Admin Orders')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('admin/orders')
export class AdminOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Xem danh sách toàn bộ đơn hàng cho Admin (lọc & phân trang)' })
  @ApiOkResponse({ type: OrderListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query parameters không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @Query() query: AdminOrdersQueryDto,
  ): Promise<PaginatedResponseData<OrderListItemResponseDto>> {
    return this.ordersService.findAllAdmin(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết đơn hàng bất kỳ cho Admin' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đơn hàng' })
  @ApiOkResponse({ type: OrderDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy đơn hàng (NOT_FOUND)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  findOne(@Param('id', AppParseUUIDPipe) id: string): Promise<OrderDetailResponseDto> {
    return this.ordersService.findOneAdmin(id);
  }

  @Patch(':id/status')
  @ApiOperation({
    summary:
      'Cập nhật trạng thái đơn hàng theo State Machine (Admin không set paymentStatus trực tiếp)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đơn hàng' })
  @ApiOkResponse({ type: OrderDetailResponseDto })
  @ApiBadRequestResponse({
    description:
      'UUID hoặc dữ liệu không hợp lệ, hoặc thiếu cancelReason khi hủy (VALIDATION_ERROR)',
  })
  @ApiNotFoundResponse({ description: 'Không tìm thấy đơn hàng (NOT_FOUND)' })
  @ApiConflictResponse({
    description:
      'Chuyển trạng thái không hợp lệ theo bảng State Machine (INVALID_ORDER_TRANSITION)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  updateStatus(
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
  ): Promise<OrderDetailResponseDto> {
    return this.ordersService.updateStatusByAdmin(id, dto);
  }

  @Patch(':id/confirm-refund')
  @ApiOperation({
    summary:
      'Xác nhận đã hoàn tiền thủ công cho đơn VNPAY (CANCELLED & REFUND_PENDING -> REFUNDED)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đơn hàng' })
  @ApiOkResponse({ type: OrderDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({ description: 'Không tìm thấy đơn hàng (NOT_FOUND)' })
  @ApiConflictResponse({
    description:
      'Đơn không ở trạng thái CANCELLED & REFUND_PENDING hoặc không phải VNPAY (INVALID_ORDER_TRANSITION)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  confirmRefund(@Param('id', AppParseUUIDPipe) id: string): Promise<OrderDetailResponseDto> {
    return this.ordersService.confirmRefundByAdmin(id);
  }
}
