import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

/**
 * Entity `Category` ánh xạ 1-1 với bảng `categories` trong `InitPhase1Schema`
 * thông qua `SnakeNamingStrategy` (`T-108`, `FR-009`, `FR-010`, `BR-008`).
 *
 * Lưu ý phạm vi (`BR-008`, Out-of-Scope V1):
 * - Danh mục có cấu trúc phẳng (1 cấp), không thêm `parentId` / quan hệ cha–con.
 * - Bảng `products` tham chiếu `categories.id` với `ON DELETE RESTRICT` ->
 *   khi xóa danh mục đang có sản phẩm, PostgreSQL ném lỗi `23503` (Service ánh xạ sang `409 CATEGORY_IN_USE`).
 */
@Entity('categories')
export class Category {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 120, unique: true })
  slug: string;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
