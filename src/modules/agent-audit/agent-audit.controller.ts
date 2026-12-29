import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { type PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AgentAuditService } from './agent-audit.service';
import { AgentAuditLogItemResponseDto } from './dto/agent-audit-log-response.dto';
import { AgentAuditLogsQueryDto } from './dto/agent-audit-logs-query.dto';

/**
 * Customer Controller truy vấn nhật ký hoạt động của Agent PAT (`GET /api/v1/agent-tokens/audit-logs`,
 * `T-404`, `US-20`, `FR-029`, `BR-031`, `NFR-018`, `api-specification.md` §2.11 #45).
 *
 * Guardrails bắt buộc:
 * - JWT-only & `CUSTOMER`-only: gắn `@Roles(UserRole.CUSTOMER)` (chặn `ADMIN` với `403 FORBIDDEN`)
 *   và TUYỆT ĐỐI KHÔNG gắn `@AgentScope(...)` để `AgentScopeGuard` (Default-Deny) chặn PAT với
 *   `403 AGENT_SCOPE_DENIED`.
 * - Đăng ký `AgentAuditModule` TRƯỚC `AgentTokensModule` trong `AppModule` để route tĩnh
 *   `GET /api/v1/agent-tokens/audit-logs` luôn tách bạch an toàn với `DELETE /api/v1/agent-tokens/:id`.
 * - KHÔNG gắn `ThrottlerGuard` (`NFR-002`).
 */
@ApiTags('Agent Tokens')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('agent-tokens')
export class AgentAuditController {
  constructor(private readonly agentAuditService: AgentAuditService) {}

  @Get('audit-logs')
  @ApiOperation({
    summary:
      'Xem nhật ký thao tác đột biến & lỗi 401/403/429 của Agent PAT thuộc khách hàng hiện tại (JWT-only, phân trang)',
  })
  @ApiOkResponse({ type: AgentAuditLogItemResponseDto, isArray: true })
  @ApiBadRequestResponse({
    description: 'Query phân trang hoặc tokenId UUID không hợp lệ (VALIDATION_ERROR)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER (JWT) được truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  findAuditLogs(
    @CurrentUser() currentUser: JwtUserPayload,
    @Query() query: AgentAuditLogsQueryDto,
  ): Promise<PaginatedResponseData<AgentAuditLogItemResponseDto>> {
    return this.agentAuditService.findAllByUser(currentUser.sub, query);
  }
}
