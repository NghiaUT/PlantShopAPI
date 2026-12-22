import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PG_ENUM_NAMES, ReviewStatus, ReviewTag } from '../../../common/enums/database.enums';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';
import { REVIEW_COMMENT_MAX_LENGTH } from '../reviews.constants';

/**
 * Entity `Review` ánh xạ 1-1 với bảng `reviews` trong `AddPhase2Tables`
 * thông qua `SnakeNamingStrategy` (`T-202`, `FR-024`..`FR-026`, `BR-012`..`BR-014`, `docs/architecture/data-model.md` §4.2).
 *
 * Ràng buộc DB (đã tạo trong migration `AddPhase2Tables1797385200000`):
 * - `uq_reviews_order_item_id`: UNIQUE(`order_item_id`)
 * - `chk_reviews_rating`: CHECK(`rating >= 1 AND rating <= 5`)
 * - FK `user_id`, `product_id`, `order_item_id` dùng `ON DELETE RESTRICT`
 */
@Entity('reviews')
export class Review {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'uuid', unique: true })
  orderItemId: string;

  @OneToOne(() => OrderItem, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'order_item_id' })
  orderItem: OrderItem;

  @Column({ type: 'integer' })
  rating: number;

  @Column({ type: 'varchar', length: REVIEW_COMMENT_MAX_LENGTH, nullable: true })
  comment: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  tags: ReviewTag[];

  @Column({
    type: 'enum',
    enum: ReviewStatus,
    enumName: PG_ENUM_NAMES.REVIEW_STATUS,
    default: ReviewStatus.VISIBLE,
  })
  status: ReviewStatus;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
