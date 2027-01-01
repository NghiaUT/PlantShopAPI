import { Controller, Get, Param, Patch, Query } from '@nestjs/common';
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
import { AgentScope } from '../../common/decorators/agent-scope.decorator';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { AgentScope as AgentScopeEnum, UserRole } from '../../common/enums/database.enums';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { NotificationsService } from './notifications.service';

/**
 * Customer Controller quản lý thông báo cá nhân (`/api/v1/notifications*`,
 * `T-205`, `US-11`, `FR-028`, `NFR-004`, `ADR-013`).
 *
 * Lưu ý:
 * - Chỉ `CUSTOMER` được phép truy cập (`ADMIN` bị chặn `403 FORBIDDEN`).
 * - `PATCH /api/v1/notifications/:id/read` cô lập tài nguyên theo user, trả `404 NOT_FOUND` nếu thuộc user khác (`ADR-013`).
 * - TUYỆT ĐỐI KHÔNG gắn `ThrottlerGuard` (`NFR-002`, `ADR-003`).
 */
@ApiTags('Notifications')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @AgentScope(AgentScopeEnum.READ)
  @Get()
  @ApiOperation({
    summary: 'Xem danh sách thông báo của khách hàng hiện tại (phân trang, mới nhất trước)',
  })
  @ApiOkResponse({ type: NotificationResponseDto, isArray: true })
  @ApiBadRequestResponse({ description: 'Query phân trang không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  findAll(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<NotificationResponseDto>> {
    return this.notificationsService.findAllByUser(currentUser.sub, query);
  }

  @AgentScope(AgentScopeEnum.PLAN)
  @Patch(':id/read')
  @ApiOperation({ summary: 'Đánh dấu thông báo của khách hàng hiện tại là đã đọc' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID thông báo' })
  @ApiOkResponse({ type: NotificationResponseDto })
  @ApiBadRequestResponse({ description: 'UUID thông báo không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ CUSTOMER mới được phép truy cập (FORBIDDEN)' })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy thông báo hoặc thông báo thuộc người dùng khác (NOT_FOUND)',
  })
  markAsRead(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<NotificationResponseDto> {
    return this.notificationsService.markAsRead(currentUser.sub, id);
  }
}
