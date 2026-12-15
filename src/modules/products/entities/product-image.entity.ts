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
import { Product } from './product.entity';

/**
 * Entity `ProductImage` ánh xạ 1-1 với bảng `product_images` trong `InitPhase1Schema`
 * (`T-110`, `FR-015`, `BR-009`, `ADR-011`).
 *
 * Lưu ý:
 * - Chỉ lưu `key` tương đối (`products/<uuid>.<ext>`), build full URL động qua `UploadsService.buildPublicUrl`.
 * - Ràng buộc `UNIQUE (product_id, key)` cấm trùng key trong cùng 1 sản phẩm, nhưng cho phép dùng chung giữa các sản phẩm khác nhau.
 */
@Entity('product_images')
@Unique('uq_product_images_product_key', ['productId', 'key'])
export class ProductImage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, (product) => product.images, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 255 })
  key: string;

  @Column({ type: 'integer', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
