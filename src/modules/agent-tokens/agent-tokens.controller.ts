import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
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
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppParseUUIDPipe } from '../../common/pipes/parse-uuid.pipe';
import { AgentTokensService } from './agent-tokens.service';
import {
  AgentTokenListItemResponseDto,
  CreateAgentTokenResponseDto,
  RevokeAgentTokenResponseDto,
} from './dto/agent-token-response.dto';
import { CreateAgentTokenDto } from './dto/create-agent-token.dto';

/**
 * Customer Controller quản lý Agent Personal Access Tokens (`/api/v1/agent-tokens*`,
 * `T-403`, `US-20`, `FR-029`, `BR-029`..`BR-031`, `BR-036`, `NFR-016`, `ADR-015`).
 *
 * Guardrails bắt buộc:
 * - JWT-only & `CUSTOMER`-only: gắn `@Roles(UserRole.CUSTOMER)` (chặn `ADMIN` với `403 FORBIDDEN`)
 *   và TUYỆT ĐỐI KHÔNG gắn `@AgentScope(...)` để `AgentScopeGuard` (Default-Deny) tự động chặn
 *   mọi request mang Agent PAT với `403 AGENT_SCOPE_DENIED`.
 * - KHÔNG hỗ trợ `PATCH /agent-tokens/:id` (token bất biến — Out-of-Scope Phase 4).
 * - KHÔNG gắn `ThrottlerGuard` (`NFR-002`).
 * - Endpoint `GET /api/v1/agent-tokens/audit-logs` thuộc phạm vi `T-404`, chưa khai báo tại đây.
 */
@ApiTags('Agent Tokens')
@ApiBearerAuth()
@Roles(UserRole.CUSTOMER)
@Controller('agent-tokens')
export class AgentTokensController {
  constructor(private readonly agentTokensService: AgentTokensService) {}

  @Post()
  @ApiOperation({
    summary: 'Tạo Agent Personal Access Token (PAT) mới cho khách hàng (JWT-only, trả token 1 lần)',
  })
  @ApiCreatedResponse({ type: CreateAgentTokenResponseDto })
  @ApiBadRequestResponse({
    description: 'DTO hoặc ràng buộc hạn mức/địa chỉ theo scope không hợp lệ (VALIDATION_ERROR)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description:
      'Chỉ CUSTOMER (JWT) được tạo (FORBIDDEN), PAT bị chặn (AGENT_SCOPE_DENIED), hoặc chưa xác thực email khi bật scope order (EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER)',
  })
  @ApiConflictResponse({
    description: 'Đã đạt giới hạn tối đa 5 Agent PAT đang hoạt động (AGENT_TOKEN_LIMIT_REACHED)',
  })
  create(
    @CurrentUser() currentUser: JwtUserPayload,
    @Body() dto: CreateAgentTokenDto,
  ): Promise<CreateAgentTokenResponseDto> {
    return this.agentTokensService.create(currentUser.sub, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'Xem danh sách Agent PAT của khách hàng hiện tại (JWT-only, không phân trang)',
  })
  @ApiOkResponse({ type: AgentTokenListItemResponseDto, isArray: true })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER (JWT) được truy cập (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  findAll(@CurrentUser() currentUser: JwtUserPayload): Promise<AgentTokenListItemResponseDto[]> {
    return this.agentTokensService.findAllByUser(currentUser.sub);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Thu hồi tức thì một Agent PAT của khách hàng hiện tại (JWT-only, idempotent)',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID của Agent PAT cần thu hồi' })
  @ApiOkResponse({ type: RevokeAgentTokenResponseDto })
  @ApiBadRequestResponse({ description: 'UUID token không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({
    description: 'Chỉ CUSTOMER (JWT) được thu hồi (FORBIDDEN / AGENT_SCOPE_DENIED)',
  })
  @ApiNotFoundResponse({
    description: 'Không tìm thấy token hoặc token thuộc người dùng khác (NOT_FOUND)',
  })
  revoke(
    @CurrentUser() currentUser: JwtUserPayload,
    @Param('id', AppParseUUIDPipe) id: string,
  ): Promise<RevokeAgentTokenResponseDto> {
    return this.agentTokensService.revoke(currentUser.sub, id);
  }
}
