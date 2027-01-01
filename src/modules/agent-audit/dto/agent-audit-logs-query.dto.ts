import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

/**
 * Query DTO cho `GET /api/v1/agent-tokens/audit-logs` (`T-404`, `FR-029`, `api-specification.md` §2.11 #45).
 * Hỗ trợ phân trang (`page`, `limit`) và lọc tùy chọn theo `tokenId` (UUID).
 */
export class AgentAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    example: '60000000-0000-4000-8000-000000000001',
    description: 'Lọc nhật ký theo UUID của một Agent PAT thuộc người dùng hiện tại',
  })
  @IsOptional()
  @IsUUID()
  tokenId?: string;
}
