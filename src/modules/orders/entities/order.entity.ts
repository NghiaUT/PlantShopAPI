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
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  PG_ENUM_NAMES,
} from '../../../common/enums/database.enums';
import { bigintTransformer } from '../../../common/transformers/bigint.transformer';
import { AgentToken } from '../../agent-tokens/entities/agent-token.entity';
import { User } from '../../users/entities/user.entity';
import { OrderItem } from './order-item.entity';

/**
 * Entity `Order` ánh xạ 1-1 với bảng `orders` trong `InitPhase1Schema`
 * thông qua `SnakeNamingStrategy` (`T-114`, `ADR-001`, `ADR-004`, `NFR-012`, `docs/architecture/data-model.md`).
 *
 * Lưu ý: 4 cột tổng tiền (`subtotal`, `shippingFee`, `discountAmount`, `totalAmount`) dùng `bigint`
 * kèm `bigintTransformer` để tránh tràn `int4` và giữ số nguyên VND an toàn.
 */
@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @Column({ type: 'varchar', length: 100 })
  receiverName: string;

  @Column({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'varchar', length: 500 })
  address: string;

  @Column({
    type: 'enum',
    enum: PaymentMethod,
    enumName: PG_ENUM_NAMES.PAYMENT_METHOD,
    default: PaymentMethod.COD,
  })
  paymentMethod: PaymentMethod;

  @Column({
    type: 'enum',
    enum: OrderStatus,
    enumName: PG_ENUM_NAMES.ORDER_STATUS,
    default: OrderStatus.PENDING,
  })
  orderStatus: OrderStatus;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    enumName: PG_ENUM_NAMES.PAYMENT_STATUS,
    default: PaymentStatus.UNPAID,
  })
  paymentStatus: PaymentStatus;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  subtotal: number;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  shippingFee: number;

  @Column({ type: 'integer', default: 0 })
  usedPoints: number;

  @Column({ type: 'bigint', default: 0, transformer: bigintTransformer })
  discountAmount: number;

  @Column({ type: 'integer', default: 0 })
  earnedPoints: number;

  @Column({ type: 'bigint', transformer: bigintTransformer })
  totalAmount: number;

  @Column({ type: 'boolean', default: false })
  isPointsAwarded: boolean;

  @Column({ type: 'varchar', length: 500, nullable: true })
  cancelReason: string | null;

  @Column({
    type: 'enum',
    enum: CancelledBy,
    enumName: PG_ENUM_NAMES.CANCELLED_BY,
    nullable: true,
  })
  cancelledBy: CancelledBy | null;

  @Column({ type: 'varchar', length: 32, nullable: true, unique: true })
  vnpTxnRef: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  vnpTransactionNo: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  vnpPayDate: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  paymentExpiresAt: Date | null;

  @Column({ type: 'uuid', nullable: true })
  createdByAgentTokenId: string | null;

  @ManyToOne(() => AgentToken, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'created_by_agent_token_id' })
  createdByAgentToken: AgentToken | null;

  @OneToMany(() => OrderItem, (item) => item.order)
  items: OrderItem[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
