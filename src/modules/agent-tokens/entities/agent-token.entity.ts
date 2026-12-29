import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { AgentScope } from '../../../common/enums/database.enums';
import { bigintTransformer } from '../../../common/transformers/bigint.transformer';
import { User } from '../../users/entities/user.entity';
import {
  AGENT_TOKEN_ADDRESS_MAX_LENGTH,
  AGENT_TOKEN_HASH_LENGTH,
  AGENT_TOKEN_NAME_MAX_LENGTH,
  AGENT_TOKEN_PHONE_MAX_LENGTH,
  AGENT_TOKEN_PREFIX_MAX_LENGTH,
  AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
} from '../agent-tokens.constants';

/**
 * Entity `AgentToken` ánh xạ 1-1 với bảng `agent_tokens` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-403`, `FR-029`, `BR-029`, `BR-030`, `NFR-016`, `data-model.md` §4.3).
 *
 * Ràng buộc & Index DB (đã tạo trong migration `AddPhase4AgentNativeTables1798200000000`):
 * - `pk_agent_tokens`: PRIMARY KEY(`id`)
 * - `uq_agent_tokens_token_hash`: UNIQUE(`token_hash`)
 * - `fk_agent_tokens_user`: FK `user_id` → `users.id` (`ON DELETE CASCADE`)
 * - `chk_agent_tokens_scopes`: `cardinality(scopes) >= 1 AND scopes <@ ARRAY['read','plan','order']::text[]`
 * - `chk_agent_tokens_max_orders_per_day`: `max_orders_per_day IS NULL OR max_orders_per_day >= 1`
 * - `chk_agent_tokens_max_order_subtotal`: `max_order_subtotal IS NULL OR max_order_subtotal >= 1000`
 * - `idx_agent_tokens_user_revoked_expires`: Composite B-Tree `("user_id", "revoked_at", "expires_at")`
 * - Trigger `trg_agent_tokens_updated_at`: tự cập nhật `updated_at` khi `UPDATE`
 */
@Entity('agent_tokens')
export class AgentToken {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: AGENT_TOKEN_NAME_MAX_LENGTH })
  name: string;

  @Column({ type: 'varchar', length: AGENT_TOKEN_PREFIX_MAX_LENGTH })
  tokenPrefix: string;

  /**
   * Bắt buộc đặt `select: false` để không bao giờ lộ hash SHA-256 ra truy vấn mặc định (`NFR-016`).
   */
  @Column({ type: 'varchar', length: AGENT_TOKEN_HASH_LENGTH, unique: true, select: false })
  tokenHash: string;

  @Column({ type: 'text', array: true })
  scopes: AgentScope[];

  @Column({ type: 'boolean', default: false })
  allowUsePoints: boolean;

  @Column({ type: 'integer', nullable: true })
  maxOrdersPerDay: number | null;

  @Column({ type: 'bigint', nullable: true, transformer: bigintTransformer })
  maxOrderSubtotal: number | null;

  @Column({ type: 'varchar', length: AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH, nullable: true })
  shippingReceiverName: string | null;

  @Column({ type: 'varchar', length: AGENT_TOKEN_PHONE_MAX_LENGTH, nullable: true })
  shippingPhone: string | null;

  @Column({ type: 'varchar', length: AGENT_TOKEN_ADDRESS_MAX_LENGTH, nullable: true })
  shippingAddress: string | null;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @Column({ type: 'timestamptz', nullable: true })
  lastUsedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
