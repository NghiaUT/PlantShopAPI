import { ApiProperty } from '@nestjs/swagger';

/**
 * Response DTO cho từng phần tử trong `GET /api/v1/agent-tokens/audit-logs`
 * (`200 OK`, phân trang, `T-404`, `FR-029`, `NFR-018`, `api-specification.md` §2.11 #45).
 */
export class AgentAuditLogItemResponseDto {
  @ApiProperty({ format: 'uuid', example: '70000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '60000000-0000-4000-8000-000000000001',
    description: 'UUID của Agent PAT thực hiện request (null nếu token đã bị xóa khỏi DB)',
  })
  tokenId: string | null;

  @ApiProperty({ example: 'ps_pat_9a1b2c3d', maxLength: 16 })
  tokenPrefix: string;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 100,
    example: 'create_shopping_plan',
    description: 'Tên MCP tool đã chuẩn hóa từ header X-MCP-Tool (null nếu gọi REST trực tiếp)',
  })
  mcpTool: string | null;

  @ApiProperty({ example: 'POST', maxLength: 10 })
  method: string;

  @ApiProperty({ example: '/api/v1/shopping-plans', maxLength: 255 })
  path: string;

  @ApiProperty({ example: 201 })
  statusCode: number;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 64,
    example: null,
    description: 'Mã lỗi chuẩn trong ERROR_CODES khi request thất bại (null nếu thành công)',
  })
  errorCode: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 50,
    example: 'shopping_plan',
    description: 'Loại tài nguyên liên quan (vd: order, shopping_plan, care_plan, wishlist)',
  })
  resourceType: string | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    example: '80000000-0000-4000-8000-000000000001',
    description: 'UUID tài nguyên liên quan (nếu trích xuất được UUID hợp lệ)',
  })
  resourceId: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    maxLength: 300,
    example: 'POST /api/v1/shopping-plans -> 201',
    description: 'Tóm tắt ngắn hiển thị trên Agent Hub',
  })
  summary: string | null;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-29T04:20:00.000Z' })
  createdAt: Date;
}
