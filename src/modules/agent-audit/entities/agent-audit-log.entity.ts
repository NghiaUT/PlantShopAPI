import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AgentToken } from '../../agent-tokens/entities/agent-token.entity';
import { User } from '../../users/entities/user.entity';
import {
  AGENT_AUDIT_ERROR_CODE_MAX_LENGTH,
  AGENT_AUDIT_MCP_TOOL_MAX_LENGTH,
  AGENT_AUDIT_METHOD_MAX_LENGTH,
  AGENT_AUDIT_PATH_MAX_LENGTH,
  AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH,
  AGENT_AUDIT_SUMMARY_MAX_LENGTH,
  AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH,
} from '../agent-audit.constants';

/**
 * Entity `AgentAuditLog` ánh xạ 1-1 với bảng `agent_audit_logs` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-404`, `FR-029`, `FR-030`, `NFR-018`, `data-model.md` §4.3 Bảng 12).
 *
 * Ràng buộc & Index DB (đã tạo trong migration `AddPhase4AgentNativeTables1798200000000`):
 * - `pk_agent_audit_logs`: PRIMARY KEY(`id`)
 * - `fk_agent_audit_logs_user`: FK `user_id` (`NOT NULL`) → `users.id` (`ON DELETE CASCADE`)
 * - `fk_agent_audit_logs_token`: FK `token_id` (`NULL`) → `agent_tokens.id` (`ON DELETE SET NULL`)
 * - `idx_agent_audit_logs_user_created_at`: Composite B-Tree `("user_id", "created_at" DESC)`
 * - Trigger `trg_agent_audit_logs_updated_at`: tự cập nhật `updated_at` khi `UPDATE`
 */
@Entity('agent_audit_logs')
export class AgentAuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid', nullable: true })
  tokenId: string | null;

  @ManyToOne(() => AgentToken, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'token_id' })
  token: AgentToken | null;

  @Column({ type: 'varchar', length: AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH })
  tokenPrefix: string;

  @Column({ type: 'varchar', length: AGENT_AUDIT_MCP_TOOL_MAX_LENGTH, nullable: true })
  mcpTool: string | null;

  @Column({ type: 'varchar', length: AGENT_AUDIT_METHOD_MAX_LENGTH })
  method: string;

  @Column({ type: 'varchar', length: AGENT_AUDIT_PATH_MAX_LENGTH })
  path: string;

  @Column({ type: 'integer' })
  statusCode: number;

  @Column({ type: 'varchar', length: AGENT_AUDIT_ERROR_CODE_MAX_LENGTH, nullable: true })
  errorCode: string | null;

  @Column({ type: 'varchar', length: AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH, nullable: true })
  resourceType: string | null;

  @Column({ type: 'uuid', nullable: true })
  resourceId: string | null;

  @Column({ type: 'varchar', length: AGENT_AUDIT_SUMMARY_MAX_LENGTH, nullable: true })
  summary: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
