import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Product } from '../../products/entities/product.entity';
import { SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH } from '../shopping-plans.constants';
import { ShoppingPlan } from './shopping-plan.entity';

/**
 * Entity `ShoppingPlanItem` ánh xạ 1-1 với bảng `shopping_plan_items` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-405`, `FR-031`, `BR-032`, `data-model.md` §4.3 Bảng 14).
 *
 * Ràng buộc DB (đã tạo trong migration `AddPhase4AgentNativeTables1798200000000`):
 * - `pk_shopping_plan_items`: PRIMARY KEY(`id`)
 * - `uq_shopping_plan_items_plan_product`: UNIQUE(`plan_id`, `product_id`)
 * - `chk_shopping_plan_items_quantity`: `quantity >= 1 AND quantity <= 99`
 * - `fk_shopping_plan_items_plan`: FK `plan_id` → `shopping_plans.id` (`ON DELETE CASCADE`)
 * - `fk_shopping_plan_items_product`: FK `product_id` → `products.id` (`ON DELETE RESTRICT`)
 * - Trigger `trg_shopping_plan_items_updated_at`: tự cập nhật `updated_at` khi `UPDATE`
 */
@Entity('shopping_plan_items')
@Unique('uq_shopping_plan_items_plan_product', ['planId', 'productId'])
export class ShoppingPlanItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  planId: string;

  @ManyToOne(() => ShoppingPlan, (plan) => plan.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'plan_id' })
  plan: ShoppingPlan;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'integer' })
  quantity: number;

  @Column({ type: 'varchar', length: SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH, nullable: true })
  rationale: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  warnings: string[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
