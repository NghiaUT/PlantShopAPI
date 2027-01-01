import { Body, Controller, Get, Ip, Param, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AgentScope } from '../../common/decorators/agent-scope.decorator';
import {
  type AuthContext,
  CurrentAuthContext,
  CurrentUser,
  type JwtUserPayload,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AgentScope as AgentScopeEnum, UserRole } from '../../common/enums/database.enums';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { CustomerOrdersQueryDto } from './dto/customer-orders-query.dto';
import {
  CreateOrderResponseDto,
  OrderDetailResponseDto,
  OrderListItemResponseDto,
} from './dto/order-response.dto';
import { OrdersService } from './orders.service';

/**
 * Customer Controller cho đơn hàng (`POST/GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/cancel`,
 * `T-114`, `FR-016`..`FR-018`).
 *
 * Lưu ý:
 * - Chỉ `CUSTOMER` được phép truy cập (`ADMIN` bị chặn `403 FORBIDDEN` theo ma trận RBAC).
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` để tránh gây nhiễu các test concurrency (`IT-01`, `IT-02`, `NFR-002`, `ADR-003`).
 */
@ApiTags('Orders')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @AgentScope(AgentScopeEnum.ORDER)
  @Post()
  @ApiOperation({
    summary:
      'Tạo đơn hàng mới (hỗ trợ COD, VNPAY, đổi điểm Green Points và liên kết shoppingPlanId)',
  })
  @ApiCreatedResponse({ type: CreateOrderResponseDto })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ (VALIDATION_ERROR), trùng sản phẩm (DUPLICATE_ORDER_ITEM), sản phẩm không khả dụng (PRODUCT_NOT_AVAILABLE), vượt giới hạn đổi điểm (POINTS_EXCEED_LIMIT) hoặc không đủ điểm (POINTS_NOT_ENOUGH)',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy kế hoạch mua sắm hoặc kế hoạch thuộc user khác (NOT_FOUND)',
  })
  @ApiConflictResponse({
    description:
      'Không đủ tồn kho (INSUFFICIENT_STOCK), vượt quá 2 đơn VNPAY đang chờ thanh toán (TOO_MANY_PENDING_PAYMENTS) hoặc kế hoạch mua sắm không ở trạng thái DRAFT (SHOPPING_PLAN_NOT_DRAFT)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN), hoặc vi phạm ràng buộc Agent PAT (AGENT_SCOPE_DENIED, AGENT_PAYMENT_METHOD_NOT_ALLOWED, AGENT_POINTS_NOT_ALLOWED, AGENT_ORDER_AMOUNT_EXCEEDED)',
  })
  @ApiTooManyRequestsResponse({
    description:
      'Vượt giới hạn tốc độ token (TOO_MANY_REQUESTS) hoặc vượt số đơn tối đa trong ngày GMT+7 (AGENT_DAILY_ORDER_LIMIT_EXCEEDED)',
  })
  create(
    @CurrentUser() currentUser: JwtUserPayload,
    @Body() dto: CreateOrderDto,
    @Ip() clientIp?: string,
    @CurrentAuthContext() authContext?: AuthContext,
  ): Promise<CreateOrderResponseDto> {
    if (authContext !== undefined) {
      return this.ordersService.createCustomerOrder(
        currentUser.sub,
        dto,
        clientIp ?? '127.0.0.1',
        authContext,
      );
    }

    return clientIp !== undefined
      ? this.ordersService.createCustomerOrder(currentUser.sub, dto, clientIp)
      : this.ordersService.createCustomerOrder(currentUser.sub, dto);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get()
  @ApiOperation({ summary: 'Xem lịch sử đơn hàng cá nhân (phân trang)' })
  @ApiOkResponse({ type: OrderListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query parameters không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: CustomerOrdersQueryDto,
  ): Promise<PaginatedResponseData<OrderListItemResponseDto>> {
    return this.ordersService.findAllByCustomer(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết đơn hàng cá nhân' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đơn hàng' })
  @ApiOkResponse({ type: OrderDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy đơn hàng hoặc đơn thuộc user khác (NOT_FOUND)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  findOne(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<OrderDetailResponseDto> {
    return this.ordersService.findOneByCustomer(currentUser.sub, id);
  }

  @AgentScope(AgentScopeEnum.ORDER)
  @Patch(':id/cancel')
  @ApiOperation({ summary: 'Khách hàng hủy đơn chưa xác nhận (PENDING & UNPAID)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID đơn hàng' })
  @ApiOkResponse({ type: OrderDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc dữ liệu không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy đơn hàng hoặc đơn thuộc user khác (NOT_FOUND)',
  })
  @ApiConflictResponse({
    description: 'Trạng thái đơn không cho phép hủy (INVALID_ORDER_TRANSITION)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN), thiếu scope order (AGENT_SCOPE_DENIED), hoặc PAT không phải token đã tạo đơn (AGENT_ORDER_CANCEL_FORBIDDEN)',
  })
  cancel(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: CancelOrderDto,
    @CurrentAuthContext() authContext?: AuthContext,
  ): Promise<OrderDetailResponseDto> {
    return authContext !== undefined
      ? this.ordersService.cancelByCustomer(currentUser.sub, id, dto, authContext)
      : this.ordersService.cancelByCustomer(currentUser.sub, id, dto);
  }
}
