import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { NotificationType, PG_ENUM_NAMES } from '../../../common/enums/database.enums';
import { User } from '../../users/entities/user.entity';
import {
  NOTIFICATION_MESSAGE_MAX_LENGTH,
  NOTIFICATION_TITLE_MAX_LENGTH,
} from '../notifications.constants';

/**
 * Cấu trúc dữ liệu `jsonb` của cột `notifications.metadata` (`docs/architecture/data-model.md` §4.2).
 * Với `NotificationType.BACK_IN_STOCK`, metadata chứa `{ productId: '<uuid>' }`.
 */
export interface NotificationMetadata {
  productId?: string;
  orderId?: string;
  tokenId?: string;
  tokenName?: string;
  totalAmount?: number;
}

/**
 * Entity `Notification` ánh xạ 1-1 với bảng `notifications` trong `AddPhase2Tables`
 * thông qua `SnakeNamingStrategy` (`T-205`, `FR-028`, `BR-016`, `docs/architecture/data-model.md` §4.2).
 *
 * Ràng buộc & Index DB (đã tạo trong migration `AddPhase2Tables1797385200000`):
 * - `pk_notifications`: PRIMARY KEY(`id`)
 * - `fk_notifications_user`: FK `user_id` → `users.id` (`ON DELETE CASCADE`)
 * - `idx_notifications_user_created_at`: Composite B-Tree index `("user_id", "created_at" DESC)`
 * - Trigger `trg_notifications_updated_at`: tự cập nhật `updated_at` khi `UPDATE`
 */
@Entity('notifications')
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({
    type: 'enum',
    enum: NotificationType,
    enumName: PG_ENUM_NAMES.NOTIFICATION_TYPE,
    default: NotificationType.BACK_IN_STOCK,
  })
  type: NotificationType;

  @Column({ type: 'varchar', length: NOTIFICATION_TITLE_MAX_LENGTH })
  title: string;

  @Column({ type: 'varchar', length: NOTIFICATION_MESSAGE_MAX_LENGTH })
  message: string;

  @Column({ type: 'jsonb', default: () => "'{}'::jsonb" })
  metadata: NotificationMetadata;

  @Column({ type: 'boolean', default: false })
  isRead: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
