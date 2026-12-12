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
  CareLevel,
  LightRequirement,
  PG_ENUM_NAMES,
  ProductSize,
  ProductType,
  SoilType,
} from '../../../common/enums/database.enums';
import { Category } from '../../categories/entities/category.entity';
import { ProductImage } from './product-image.entity';

/**
 * Entity `Product` ánh xạ 1-1 với bảng `products` trong `InitPhase1Schema`
 * thông qua `SnakeNamingStrategy` (`T-110`, `FR-015`, `BR-009`, `docs/architecture/data-model.md`).
 */
@Entity('products')
export class Product {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => Category, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id' })
  category: Category;

  @Column({ type: 'varchar', length: 200 })
  name: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  scientificName: string | null;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'text' })
  searchText: string;

  @Column({ type: 'enum', enum: ProductType, enumName: PG_ENUM_NAMES.PRODUCT_TYPE })
  productType: ProductType;

  @Column({ type: 'integer' })
  price: number;

  @Column({ type: 'integer', default: 0 })
  stock: number;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @Column({
    type: 'enum',
    enum: ProductSize,
    enumName: PG_ENUM_NAMES.PRODUCT_SIZE,
    nullable: true,
  })
  size: ProductSize | null;

  @Column({
    type: 'enum',
    enum: SoilType,
    enumName: PG_ENUM_NAMES.SOIL_TYPE,
    nullable: true,
  })
  soilType: SoilType | null;

  @Column({
    type: 'enum',
    enum: LightRequirement,
    enumName: PG_ENUM_NAMES.LIGHT_REQUIREMENT,
    nullable: true,
  })
  lightRequirement: LightRequirement | null;

  @Column({ type: 'integer', nullable: true })
  wateringIntervalDays: number | null;

  @Column({
    type: 'enum',
    enum: CareLevel,
    enumName: PG_ENUM_NAMES.CARE_LEVEL,
    nullable: true,
  })
  careLevel: CareLevel | null;

  @Column({ type: 'boolean', nullable: true })
  isPetFriendly: boolean | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  toxicityNote: string | null;

  @Column({ type: 'jsonb', nullable: true })
  careTips: string[] | null;

  @Column({ type: 'double precision', default: 0 })
  avgRating: number;

  @Column({ type: 'integer', default: 0 })
  ratingCount: number;

  @OneToMany(() => ProductImage, (image) => image.product)
  images: ProductImage[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}
