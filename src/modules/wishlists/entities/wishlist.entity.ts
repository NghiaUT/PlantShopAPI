import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Product } from '../../products/entities/product.entity';
import { User } from '../../users/entities/user.entity';

/**
 * Entity `Wishlist` ánh xạ 1-1 với bảng `wishlists` trong `AddPhase2Tables`
 * thông qua `SnakeNamingStrategy` (`T-204`, `FR-027`, `BR-015`, `docs/architecture/data-model.md` §4.2).
 *
 * Ràng buộc DB (đã tạo trong migration `AddPhase2Tables1797385200000`):
 * - `uq_wishlists_user_product`: UNIQUE(`user_id`, `product_id`)
 * - `idx_wishlists_product_id`: B-Tree index trên `product_id` (phục vụ sự kiện `product.restocked` ở `T-205`)
 * - FK `user_id` → `users.id` (`ON DELETE CASCADE`)
 * - FK `product_id` → `products.id` (`ON DELETE CASCADE`)
 */
@Entity('wishlists')
@Unique('uq_wishlists_user_product', ['userId', 'productId'])
@Index('idx_wishlists_product_id', ['productId'])
export class Wishlist {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
