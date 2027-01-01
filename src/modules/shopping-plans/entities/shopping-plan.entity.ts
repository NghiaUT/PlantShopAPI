import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import {
  LightRequirement,
  PG_ENUM_NAMES,
  ShoppingPlanStatus,
} from '../../../common/enums/database.enums';
import { bigintTransformer } from '../../../common/transformers/bigint.transformer';
import { Order } from '../../orders/entities/order.entity';
import { User } from '../../users/entities/user.entity';
import {
  SHOPPING_PLAN_NOTES_MAX_LENGTH,
  SHOPPING_PLAN_TITLE_MAX_LENGTH,
} from '../shopping-plans.constants';
import { ShoppingPlanItem } from './shopping-plan-item.entity';

/**
 * Ngữ cảnh không gian lưu trong cột JSONB `shopping_plans.space_profile`
 * (`FR-031`, `data-model.md` §4.3 Bảng 13).
 */
export interface ShoppingPlanSpaceProfile {
  lightRequirement?: LightRequirement;
  hasPets?: boolean;
  wateringIntervalDays?: number;
  roomNote?: string;
}

/**
 * Entity `ShoppingPlan` ánh xạ 1-1 với bảng `shopping_plans` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-405`, `FR-031`, `BR-032`, `ADR-018`, `data-model.md` §4.3 Bảng 13).
 *
 * Ràng buộc & Index DB (đã tạo trong migration `AddPhase4AgentNativeTables1798200000000`):
 * - `pk_shopping_plans`: PRIMARY KEY(`id`)
 * - `uq_shopping_plans_converted_order_id`: UNIQUE(`converted_order_id`)
 * - `chk_shopping_plans_budget_vnd`: `budget_vnd IS NULL OR budget_vnd > 0`
 * - `fk_shopping_plans_user`: FK `user_id` → `users.id` (`ON DELETE CASCADE`)
 * - `fk_shopping_plans_converted_order`: FK `converted_order_id` → `orders.id` (`ON DELETE SET NULL`)
 * - `idx_shopping_plans_user_status_updated_at`: Composite B-Tree `("user_id", "status", "updated_at" DESC)`
 * - Trigger `trg_shopping_plans_updated_at`: tự cập nhật `updated_at` khi `UPDATE`
 */
@Entity('shopping_plans')
export class ShoppingPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: SHOPPING_PLAN_TITLE_MAX_LENGTH })
  title: string;

  @Column({ type: 'jsonb', nullable: true })
  spaceProfile: ShoppingPlanSpaceProfile | null;

  @Column({ type: 'bigint', nullable: true, transformer: bigintTransformer })
  budgetVnd: number | null;

  @Column({
    type: 'enum',
    enum: ShoppingPlanStatus,
    enumName: PG_ENUM_NAMES.SHOPPING_PLAN_STATUS,
    default: ShoppingPlanStatus.DRAFT,
  })
  status: ShoppingPlanStatus;

  @Column({ type: 'uuid', nullable: true, unique: true })
  convertedOrderId: string | null;

  @ManyToOne(() => Order, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'converted_order_id' })
  convertedOrder: Order | null;

  @Column({ type: 'varchar', length: SHOPPING_PLAN_NOTES_MAX_LENGTH, nullable: true })
  notes: string | null;

  @OneToMany(() => ShoppingPlanItem, (item) => item.plan)
  items: ShoppingPlanItem[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
