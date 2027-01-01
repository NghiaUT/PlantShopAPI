import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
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
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AgentScope as AgentScopeEnum, UserRole } from '../../common/enums/database.enums';
import { type PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { CarePlansService } from './care-plans.service';
import {
  CarePlanDetailResponseDto,
  CarePlanResponseDto,
  CreateCareLogResponseDto,
  DeleteCarePlanResponseDto,
  DueCarePlanItemResponseDto,
} from './dto/care-plan-response.dto';
import { CarePlansQueryDto } from './dto/care-plans-query.dto';
import { CreateCareLogDto } from './dto/create-care-log.dto';
import { CreateCarePlanDto } from './dto/create-care-plan.dto';
import { UpdateCarePlanDto } from './dto/update-care-plan.dto';

/**
 * Customer Controller quản lý Lịch chăm sóc cây Pull-based (`/api/v1/care-plans*`,
 * `T-410`, `US-23`, `FR-034`, `BR-031`, `BR-035`, `BR-036`, `NFR-019`, `ADR-016`).
 *
 * Guardrails bắt buộc:
 * - Chỉ `CUSTOMER` được truy cập (`@Roles(UserRole.CUSTOMER)`).
 * - Gắn `@AgentScope('read' | 'plan')` đúng từng route theo ma trận `BR-031` (không gắn ở mức class).
 * - Route tĩnh `GET /care-plans/due` BẮT BUỘC khai báo TRƯỚC `GET /care-plans/:id`.
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` (`NFR-002`).
 */
@ApiTags('Care Plans')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('care-plans')
export class CarePlansController {
  constructor(private readonly carePlansService: CarePlansService) {}

  @AgentScope(AgentScopeEnum.PLAN)
  @Post()
  @ApiOperation({
    summary: 'Tạo lịch chăm sóc cây từ orderItemId (đơn DELIVERED) hoặc productId (PLANT)',
  })
  @ApiCreatedResponse({ type: CarePlanResponseDto })
  @ApiBadRequestResponse({
    description: 'Payload không hợp lệ hoặc sản phẩm không phải PLANT (CARE_PLAN_PLANT_ONLY)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope plan được truy cập',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy sản phẩm hoặc dòng đơn hàng (NOT_FOUND / ORDER_ITEM_NOT_FOUND)',
  })
  @ApiConflictResponse({
    description: 'Đơn hàng chưa ở trạng thái DELIVERED (ORDER_NOT_DELIVERED)',
  })
  create(
    @CurrentUser() currentUser: JwtUserPayload,
    @Body() dto: CreateCarePlanDto,
  ): Promise<CarePlanResponseDto> {
    return this.carePlansService.create(currentUser.sub, dto);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get()
  @ApiOperation({
    summary: 'Xem danh sách lịch chăm sóc cây của khách hàng hiện tại (phân trang)',
  })
  @ApiOkResponse({ type: CarePlanResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope read được truy cập',
  })
  findAll(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: CarePlansQueryDto,
  ): Promise<PaginatedResponseData<CarePlanResponseDto>> {
    return this.carePlansService.findAllByUser(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get('due')
  @ApiOperation({
    summary:
      'Xem danh sách cây đang theo dõi đến hạn / quá hạn tưới hôm nay theo Asia/Ho_Chi_Minh (GMT+7)',
  })
  @ApiOkResponse({ type: DueCarePlanItemResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query phân trang không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope read được truy cập',
  })
  findDue(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<DueCarePlanItemResponseDto>> {
    return this.carePlansService.findDueByUser(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.READ)
  @Get(':id')
  @ApiOperation({
    summary: 'Xem chi tiết lịch chăm sóc cây kèm nhật ký chăm sóc gần nhất',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID lịch chăm sóc cây' })
  @ApiOkResponse({ type: CarePlanDetailResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope read được truy cập',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy lịch chăm sóc hoặc thuộc người dùng khác (NOT_FOUND)',
  })
  findOne(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<CarePlanDetailResponseDto> {
    return this.carePlansService.findOneByUser(currentUser.sub, id);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Patch(':id')
  @ApiOperation({
    summary: 'Cập nhật thông tin lịch chăm sóc cây (tính lại hạn tưới GMT+7 ngay lập tức)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID lịch chăm sóc cây' })
  @ApiOkResponse({ type: CarePlanResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc payload không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope plan được truy cập',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy lịch chăm sóc hoặc thuộc người dùng khác (NOT_FOUND)',
  })
  update(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: UpdateCarePlanDto,
  ): Promise<CarePlanResponseDto> {
    return this.carePlansService.update(currentUser.sub, id, dto);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Delete(':id')
  @ApiOperation({
    summary: 'Xóa lịch chăm sóc cây (cascade xóa toàn bộ care_logs liên quan)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID lịch chăm sóc cây' })
  @ApiOkResponse({ type: DeleteCarePlanResponseDto })
  @ApiBadRequestResponse({ description: 'UUID không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope plan được truy cập',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy lịch chăm sóc hoặc thuộc người dùng khác (NOT_FOUND)',
  })
  remove(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<DeleteCarePlanResponseDto> {
    return this.carePlansService.remove(currentUser.sub, id);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Post(':id/logs')
  @ApiOperation({
    summary: 'Ghi nhật ký chăm sóc cây (WATER tự cập nhật last_watered_at trong cùng transaction)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID lịch chăm sóc cây' })
  @ApiCreatedResponse({ type: CreateCareLogResponseDto })
  @ApiBadRequestResponse({ description: 'UUID hoặc payload không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER hoặc Agent PAT có scope plan được truy cập',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy lịch chăm sóc hoặc thuộc người dùng khác (NOT_FOUND)',
  })
  createLog(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
    @Body() dto: CreateCareLogDto,
  ): Promise<CreateCareLogResponseDto> {
    return this.carePlansService.createLog(currentUser.sub, id, dto);
  }
}
