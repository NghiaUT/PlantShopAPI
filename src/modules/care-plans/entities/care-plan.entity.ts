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
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';
import { CareLog } from './care-log.entity';

/**
 * Entity `CarePlan` ánh xạ 1-1 với bảng `care_plans` trong `AddPhase4AgentNativeTables`
 * thông qua `SnakeNamingStrategy` (`T-410`, `FR-034`, `BR-035`, `docs/architecture/data-model.md` §4.3).
 */
@Entity('care_plans')
export class CarePlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'uuid', nullable: true })
  orderItemId: string | null;

  @ManyToOne(() => OrderItem, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'order_item_id' })
  orderItem: OrderItem | null;

  @Column({ type: 'varchar', length: 120 })
  nickname: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  lightNote: string | null;

  @Column({ type: 'integer' })
  wateringIntervalDays: number;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  careTips: string[];

  @Column({ type: 'timestamptz', nullable: true })
  lastWateredAt: Date | null;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => CareLog, (log) => log.carePlan)
  logs: CareLog[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
