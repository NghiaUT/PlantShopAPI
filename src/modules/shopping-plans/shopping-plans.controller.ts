import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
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
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AgentScope } from '../../common/decorators/agent-scope.decorator';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AgentScope as AgentScopeEnum, UserRole } from '../../common/enums/database.enums';
import { type PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { CreateShoppingPlanDto } from './dto/create-shopping-plan.dto';
import {
  CheckoutPreviewResponseDto,
  ShoppingPlanDetailResponseDto,
  ShoppingPlanListItemResponseDto,
} from './dto/shopping-plan-response.dto';
import { CheckoutPreviewQueryDto, ShoppingPlansQueryDto } from './dto/shopping-plans-query.dto';
import { UpdateShoppingPlanDto } from './dto/update-shopping-plan.dto';
import { ShoppingPlansService } from './shopping-plans.service';

/**
 * Customer Controller quản lý Kế hoạch mua sắm (`Shopping Plans`) & Xem trước báo giá Handoff
 * (`POST/GET/PATCH /api/v1/shopping-plans`, `archive`, `checkout-preview`,
 * `T-405`, `US-21`, `FR-031`, `BR-031`, `BR-032`, `BR-036`, `ADR-018`).
 *
 * Guardrails bắt buộc:
 * - Chỉ `CUSTOMER` được phép truy cập (`ADMIN` bị chặn `403 FORBIDDEN`).
 * - Gắn `@AgentScope('read' | 'plan')` ở mức method (KHÔNG gắn ở mức class) theo đúng ma trận `BR-031`.
 * - KHÔNG tạo endpoint Out-of-Scope `POST /shopping-plans/:id/convert-order` (`ADR-018`).
 * - KHÔNG gắn `ThrottlerGuard` (`NFR-002`).
 */
@ApiTags('Shopping Plans')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('shopping-plans')
export class ShoppingPlansController {
  constructor(private readonly shoppingPlansService: ShoppingPlansService) {}

  @AgentScope(AgentScopeEnum.PLAN)
  @Post()
  @ApiOperation({ summary: 'Tạo kế hoạch mua sắm mới ở trạng thái DRAFT' })
  @ApiCreatedResponse({ type: ShoppingPlanDetailResponseDto })
  @ApiBadRequestResponse({
    description:
      'Dữ liệu không hợp lệ (VALIDATION_ERROR), trùng sản phẩm (DUPLICATE_PLAN_ITEM) hoặc sản phẩm không khả dụng (PRODUCT_NOT_AVAILABLE)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope plan mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  create(
    @CurrentUser() currentUser: JwtUserPayload,
    @Body() dto: CreateShoppingPlanDto,
  ): Promise<ShoppingPlanDetailResponseDto> {
    return this.shoppingPlansService.create(currentUser.sub, dto);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get()
  @ApiOperation({ summary: 'Xem danh sách kế hoạch mua sắm của khách hàng hiện tại (phân trang)' })
  @ApiOkResponse({ type: ShoppingPlanListItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query parameters không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope read mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  findAll(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: ShoppingPlansQueryDto,
  ): Promise<PaginatedResponseData<ShoppingPlanListItemResponseDto>> {
    return this.shoppingPlansService.findAllByUser(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết kế hoạch mua sắm kèm thông tin sản phẩm hiện tại' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID kế hoạch mua sắm' })
  @ApiOkResponse({ type: ShoppingPlanDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy kế hoạch mua sắm hoặc thuộc user khác (NOT_FOUND)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope read mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  findOne(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<ShoppingPlanDetailResponseDto> {
    return this.shoppingPlansService.findOneByUser(currentUser.sub, id);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Patch(':id')
  @ApiOperation({ summary: 'Cập nhật kế hoạch mua sắm đang ở trạng thái DRAFT' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID kế hoạch mua sắm' })
  @ApiOkResponse({ type: ShoppingPlanDetailResponseDto })
  @ApiBadRequestResponse({
    description:
      'UUID/dữ liệu không hợp lệ (VALIDATION_ERROR), trùng sản phẩm (DUPLICATE_PLAN_ITEM) hoặc sản phẩm không khả dụng (PRODUCT_NOT_AVAILABLE)',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy kế hoạch mua sắm hoặc thuộc user khác (NOT_FOUND)',
  })
  @ApiConflictResponse({
    description: 'Kế hoạch mua sắm không ở trạng thái DRAFT (SHOPPING_PLAN_NOT_DRAFT)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope plan mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  update(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateShoppingPlanDto,
  ): Promise<ShoppingPlanDetailResponseDto> {
    return this.shoppingPlansService.update(currentUser.sub, id, dto);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Patch(':id/archive')
  @ApiOperation({
    summary: 'Lưu trữ kế hoạch mua sắm (DRAFT -> ARCHIVED, idempotent khi đã ARCHIVED)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID kế hoạch mua sắm' })
  @ApiOkResponse({ type: ShoppingPlanDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy kế hoạch mua sắm hoặc thuộc user khác (NOT_FOUND)',
  })
  @ApiConflictResponse({
    description:
      'Kế hoạch đã chuyển thành đơn hàng (CONVERTED) không thể lưu trữ (SHOPPING_PLAN_NOT_DRAFT)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope plan mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  archive(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<ShoppingPlanDetailResponseDto> {
    return this.shoppingPlansService.archive(currentUser.sub, id);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get(':id/checkout-preview')
  @ApiOperation({
    summary: 'Xem trước báo giá live, tình trạng tồn kho và handoffUrl (không khóa kho)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID kế hoạch mua sắm' })
  @ApiOkResponse({ type: CheckoutPreviewResponseDto })
  @ApiBadRequestResponse({
    description:
      'UUID/query không hợp lệ (VALIDATION_ERROR), vượt hạn mức điểm (POINTS_EXCEED_LIMIT) hoặc không đủ điểm (POINTS_NOT_ENOUGH)',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy kế hoạch mua sắm hoặc thuộc user khác (NOT_FOUND)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai token xác thực (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER và PAT có scope read mới được phép truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  getCheckoutPreview(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
    @Query() query: CheckoutPreviewQueryDto,
  ): Promise<CheckoutPreviewResponseDto> {
    return this.shoppingPlansService.getCheckoutPreview(currentUser.sub, id, query);
  }
}
