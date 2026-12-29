import { ApiProperty } from '@nestjs/swagger';
import { AgentScope } from '../../../common/enums/database.enums';

/**
 * Response DTO cho `POST /api/v1/agent-tokens` (`201 Created`, `T-403`, `FR-029`, `api-specification.md` §2.11 #42).
 * Trường `token` (`ps_pat_...`) chỉ được trả về duy nhất 1 lần lúc tạo (`NFR-016`).
 */
export class CreateAgentTokenResponseDto {
  @ApiProperty({ format: 'uuid', example: '60000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'Cursor Shopping Assistant' })
  name: string;

  @ApiProperty({
    example: 'ps_pat_9a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b',
    description: 'Raw PAT chỉ hiển thị duy nhất 1 lần lúc tạo; lưu trữ an toàn ngay lập tức',
  })
  token: string;

  @ApiProperty({ example: 'ps_pat_9a1b2c3d' })
  tokenPrefix: string;

  @ApiProperty({ enum: AgentScope, isArray: true, example: [AgentScope.READ, AgentScope.PLAN] })
  scopes: AgentScope[];

  @ApiProperty({ example: false })
  allowUsePoints: boolean;

  @ApiProperty({ type: Number, nullable: true, example: null })
  maxOrdersPerDay: number | null;

  @ApiProperty({ type: Number, nullable: true, example: null })
  maxOrderSubtotal: number | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  shippingReceiverName: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  shippingPhone: string | null;

  @ApiProperty({ type: String, nullable: true, example: null })
  shippingAddress: string | null;

  @ApiProperty({ type: String, format: 'date-time', example: '2027-01-28T03:00:00.000Z' })
  expiresAt: Date;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-29T03:00:00.000Z' })
  createdAt: Date;
}

/**
 * Response DTO cho từng phần tử trong `GET /api/v1/agent-tokens` (`200 OK`, `T-403`, `FR-029`, `api-specification.md` §2.11 #43).
 * Không bao giờ trả `token` nguyên bản hoặc `tokenHash` (`NFR-016`).
 */
export class AgentTokenListItemResponseDto {
  @ApiProperty({ format: 'uuid', example: '60000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'Cursor Shopping Assistant' })
  name: string;

  @ApiProperty({ example: 'ps_pat_9a1b2c3d' })
  tokenPrefix: string;

  @ApiProperty({ enum: AgentScope, isArray: true, example: [AgentScope.READ, AgentScope.PLAN] })
  scopes: AgentScope[];

  @ApiProperty({ example: false })
  allowUsePoints: boolean;

  @ApiProperty({ type: Number, nullable: true, example: 3 })
  maxOrdersPerDay: number | null;

  @ApiProperty({ type: Number, nullable: true, example: 2_000_000 })
  maxOrderSubtotal: number | null;

  @ApiProperty({ type: String, nullable: true, example: 'Nguyễn Văn A' })
  shippingReceiverName: string | null;

  @ApiProperty({ type: String, nullable: true, example: '0912345678' })
  shippingPhone: string | null;

  @ApiProperty({ type: String, nullable: true, example: '123 Đường Láng, Đống Đa, Hà Nội' })
  shippingAddress: string | null;

  @ApiProperty({ type: String, format: 'date-time', example: '2027-01-28T03:00:00.000Z' })
  expiresAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    nullable: true,
    example: '2026-12-29T04:15:00.000Z',
  })
  lastUsedAt: Date | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: null })
  revokedAt: Date | null;

  @ApiProperty({
    example: true,
    description: 'true khi token chưa bị thu hồi (revokedAt === null) và chưa hết hạn',
  })
  isActive: boolean;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-29T03:00:00.000Z' })
  createdAt: Date;
}

/**
 * Response DTO cho `DELETE /api/v1/agent-tokens/:id` (`200 OK`, `T-403`, `FR-029`, `api-specification.md` §2.11 #44).
 */
export class RevokeAgentTokenResponseDto {
  @ApiProperty({ format: 'uuid', example: '60000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-29T05:00:00.000Z' })
  revokedAt: Date;
}
