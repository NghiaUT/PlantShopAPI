import { ApiProperty } from '@nestjs/swagger';
import {
  CareLevel,
  LightRequirement,
  ProductSize,
  ProductType,
  SoilType,
} from '../../../common/enums/database.enums';

/**
 * DTO ảnh sản phẩm trong phản hồi chi tiết (`T-110`, `ADR-011`).
 */
export class ProductImageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'products/550e8400-e29b-41d4-a716-446655440000.jpg' })
  key: string;

  @ApiProperty({
    example: 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
  })
  url: string;

  @ApiProperty({ example: 0 })
  sortOrder: number;
}

/**
 * DTO phần tử danh sách sản phẩm cho Admin (`GET /api/v1/admin/products`, `T-110`, `FR-015`).
 */
export class AdminProductListItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ example: 'Cây Trầu Bà Lá Xẻ Monstera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'Monstera deliciosa' })
  scientificName: string | null;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiProperty({ example: 250000 })
  price: number;

  @ApiProperty({ example: 15 })
  stock: number;

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiProperty({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ enum: SoilType, nullable: true, example: SoilType.WELL_DRAINING })
  soilType: SoilType | null;

  @ApiProperty({ enum: LightRequirement, nullable: true, example: LightRequirement.MEDIUM_LIGHT })
  lightRequirement: LightRequirement | null;

  @ApiProperty({ enum: CareLevel, nullable: true, example: CareLevel.EASY })
  careLevel: CareLevel | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  isPetFriendly: boolean | null;

  @ApiProperty({ example: 4.5 })
  avgRating: number;

  @ApiProperty({ example: 12 })
  ratingCount: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
  })
  thumbnailUrl: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

/**
 * DTO chi tiết sản phẩm cho Admin (`GET/POST/PATCH /api/v1/admin/products*`, `T-110`, `FR-015`).
 */
export class AdminProductResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ example: 'Cây Trầu Bà Lá Xẻ Monstera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'Monstera deliciosa' })
  scientificName: string | null;

  @ApiProperty({ example: 'Cây nội thất lá xẻ độc đáo, dễ thích nghi môi trường trong nhà.' })
  description: string;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiProperty({ example: 250000 })
  price: number;

  @ApiProperty({ example: 0 })
  stock: number;

  @ApiProperty({ example: true })
  isActive: boolean;

  @ApiProperty({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ enum: SoilType, nullable: true, example: SoilType.WELL_DRAINING })
  soilType: SoilType | null;

  @ApiProperty({ enum: LightRequirement, nullable: true, example: LightRequirement.MEDIUM_LIGHT })
  lightRequirement: LightRequirement | null;

  @ApiProperty({ type: Number, nullable: true, example: 5 })
  wateringIntervalDays: number | null;

  @ApiProperty({ enum: CareLevel, nullable: true, example: CareLevel.EASY })
  careLevel: CareLevel | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  isPetFriendly: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Nhựa cây có thể gây kích ứng nhẹ nếu thú cưng nhai phải lá.',
  })
  toxicityNote: string | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    example: ['Lau bụi lá định kỳ mỗi tuần'],
  })
  careTips: string[] | null;

  @ApiProperty({ example: 0 })
  avgRating: number;

  @ApiProperty({ example: 0 })
  ratingCount: number;

  @ApiProperty({ type: ProductImageResponseDto, isArray: true })
  images: ProductImageResponseDto[];

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

/**
 * DTO phản hồi cho `PATCH /api/v1/admin/products/:id/stock` (`T-110`, `FR-015`).
 */
export class AdjustProductStockResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 10 })
  stock: number;
}

/**
 * DTO phần tử danh sách sản phẩm công khai (`GET /api/v1/products`, `T-111`, `FR-012`)
 * và từng item trong `recommendedAccessories` (`BR-011`).
 */
export class PublicProductListItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ example: 'Cây Trầu Bà Lá Xẻ Monstera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'Monstera deliciosa' })
  scientificName: string | null;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiProperty({ example: 250000 })
  price: number;

  @ApiProperty({ example: 15 })
  stock: number;

  @ApiProperty({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ enum: SoilType, nullable: true, example: SoilType.WELL_DRAINING })
  soilType: SoilType | null;

  @ApiProperty({ enum: LightRequirement, nullable: true, example: LightRequirement.MEDIUM_LIGHT })
  lightRequirement: LightRequirement | null;

  @ApiProperty({ enum: CareLevel, nullable: true, example: CareLevel.EASY })
  careLevel: CareLevel | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  isPetFriendly: boolean | null;

  @ApiProperty({ example: 4.5 })
  avgRating: number;

  @ApiProperty({ example: 12 })
  ratingCount: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
  })
  thumbnailUrl: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

/**
 * DTO gợi ý phụ kiện đi kèm cho cây (`GET /api/v1/products/:id`, `T-111`, `FR-013`, `BR-011`, `US-12`).
 */
export class RecommendedAccessoriesResponseDto {
  @ApiProperty({ type: PublicProductListItemResponseDto, isArray: true })
  pots: PublicProductListItemResponseDto[];

  @ApiProperty({ type: PublicProductListItemResponseDto, isArray: true })
  soils: PublicProductListItemResponseDto[];
}

/**
 * DTO chi tiết sản phẩm công khai (`GET /api/v1/products/:id`, `T-111`, `FR-013`, `BR-011`).
 */
export class PublicProductDetailResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ example: 'Cây Trầu Bà Lá Xẻ Monstera' })
  name: string;

  @ApiProperty({ type: String, nullable: true, example: 'Monstera deliciosa' })
  scientificName: string | null;

  @ApiProperty({ example: 'Cây nội thất lá xẻ độc đáo, dễ thích nghi môi trường trong nhà.' })
  description: string;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiProperty({ example: 250000 })
  price: number;

  @ApiProperty({ example: 15 })
  stock: number;

  @ApiProperty({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ enum: SoilType, nullable: true, example: SoilType.WELL_DRAINING })
  soilType: SoilType | null;

  @ApiProperty({ enum: LightRequirement, nullable: true, example: LightRequirement.MEDIUM_LIGHT })
  lightRequirement: LightRequirement | null;

  @ApiProperty({ type: Number, nullable: true, example: 5 })
  wateringIntervalDays: number | null;

  @ApiProperty({ enum: CareLevel, nullable: true, example: CareLevel.EASY })
  careLevel: CareLevel | null;

  @ApiProperty({ type: Boolean, nullable: true, example: false })
  isPetFriendly: boolean | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Nhựa cây có thể gây kích ứng nhẹ nếu thú cưng nhai phải lá.',
  })
  toxicityNote: string | null;

  @ApiProperty({
    type: [String],
    nullable: true,
    example: ['Lau bụi lá định kỳ mỗi tuần'],
  })
  careTips: string[] | null;

  @ApiProperty({ example: 4.5 })
  avgRating: number;

  @ApiProperty({ example: 12 })
  ratingCount: number;

  @ApiProperty({ type: ProductImageResponseDto, isArray: true })
  images: ProductImageResponseDto[];

  @ApiProperty({ type: RecommendedAccessoriesResponseDto })
  recommendedAccessories: RecommendedAccessoriesResponseDto;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;
}

/**
 * DTO phần tử gợi ý cây cảnh theo không gian sống (`POST /api/v1/products/recommend`, `T-112`, `FR-014`, `BR-010`, `US-10`).
 */
export class RecommendedPlantResponseDto extends PublicProductListItemResponseDto {
  @ApiProperty({ type: Number, nullable: true, example: 5 })
  wateringIntervalDays: number | null;

  @ApiProperty({ example: 100, minimum: 1, maximum: 100 })
  matchScore: number;

  @ApiProperty({
    type: [String],
    example: ['Phù hợp ánh sáng', 'Chu kỳ tưới phù hợp'],
  })
  reasons: string[];

  @ApiProperty({
    type: [String],
    example: [],
  })
  warnings: string[];
}
