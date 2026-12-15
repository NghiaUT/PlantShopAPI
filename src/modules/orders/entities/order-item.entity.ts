import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { PG_ENUM_NAMES, ProductSize, ProductType } from '../../../common/enums/database.enums';
import { Product } from '../../products/entities/product.entity';
import { Order } from './order.entity';

/**
 * Entity `OrderItem` ánh xạ 1-1 với bảng `order_items` trong `InitPhase1Schema`
 * thông qua `SnakeNamingStrategy` (`T-114`, `BR-002`, `docs/architecture/data-model.md`).
 *
 * Lưu ý: Lưu snapshot (`productName`, `productType`, `size`, `unitPrice`) tại thời điểm đặt hàng
 * để mọi thay đổi sản phẩm về sau không ảnh hưởng đơn đã tạo.
 */
@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  orderId: string;

  @ManyToOne(() => Order, (order) => order.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order: Order;

  @Column({ type: 'uuid' })
  productId: string;

  @ManyToOne(() => Product, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'product_id' })
  product: Product;

  @Column({ type: 'varchar', length: 200 })
  productName: string;

  @Column({ type: 'enum', enum: ProductType, enumName: PG_ENUM_NAMES.PRODUCT_TYPE })
  productType: ProductType;

  @Column({
    type: 'enum',
    enum: ProductSize,
    enumName: PG_ENUM_NAMES.PRODUCT_SIZE,
    nullable: true,
  })
  size: ProductSize | null;

  @Column({ type: 'integer' })
  unitPrice: number;

  @Column({ type: 'integer' })
  quantity: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
