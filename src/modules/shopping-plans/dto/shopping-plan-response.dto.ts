import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  LightRequirement,
  ProductSize,
  ProductType,
  ShoppingPlanStatus,
} from '../../../common/enums/database.enums';
import { ShoppingPlanSpaceProfile } from '../entities/shopping-plan.entity';
import { ShoppingPlanItemAvailabilityStatus } from '../shopping-plans.constants';

/**
 * Schema Swagger cho `spaceProfile` của Shopping Plan (`FR-031`).
 */
export class ShoppingPlanSpaceProfileResponseDto implements ShoppingPlanSpaceProfile {
  @ApiPropertyOptional({ enum: LightRequirement, example: LightRequirement.LOW_LIGHT })
  lightRequirement?: LightRequirement;

  @ApiPropertyOptional({ example: true })
  hasPets?: boolean;

  @ApiPropertyOptional({ example: 7 })
  wateringIntervalDays?: number;

  @ApiPropertyOptional({ example: 'Ban công hướng Bắc, có mái che' })
  roomNote?: string;
}

/**
 * DTO chi tiết từng dòng sản phẩm trong Shopping Plan (`GET/POST/PATCH /api/v1/shopping-plans`, `FR-031`).
 */
export class ShoppingPlanItemResponseDto {
  @ApiProperty({ format: 'uuid', example: '90000000-0000-4000-8000-000000000011' })
  id: string;

  @ApiProperty({ format: 'uuid', example: '30000000-0000-4000-8000-000000000001' })
  productId: string;

  @ApiProperty({ example: 'Cây Kim Tiền' })
  productName: string;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiPropertyOptional({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ example: 350_000, description: 'Đơn giá sản phẩm hiện tại (VND)' })
  price: number;

  @ApiProperty({ example: 12, description: 'Tồn kho sản phẩm hiện tại' })
  stock: number;

  @ApiProperty({
    example: true,
    description: 'Sản phẩm còn khả dụng hay không (product.isActive && category.isActive)',
  })
  isAvailable: boolean;

  @ApiProperty({ example: 2, description: 'Số lượng dự kiến trong kế hoạch' })
  quantity: number;

  @ApiPropertyOptional({
    nullable: true,
    example: 'Cây chịu bóng tốt, phù hợp ban công ít nắng',
  })
  rationale: string | null;

  @ApiProperty({
    type: [String],
    example: ['Tránh đặt sát luồng gió điều hòa'],
  })
  warnings: string[];
}

/**
 * DTO tóm tắt một Shopping Plan trong danh sách phân trang (`GET /api/v1/shopping-plans`, `FR-031`).
 */
export class ShoppingPlanListItemResponseDto {
  @ApiProperty({ format: 'uuid', example: '90000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'Combo ban công thiếu sáng' })
  title: string;

  @ApiPropertyOptional({ type: ShoppingPlanSpaceProfileResponseDto, nullable: true })
  spaceProfile: ShoppingPlanSpaceProfile | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1_000_000 })
  budgetVnd: number | null;

  @ApiProperty({ enum: ShoppingPlanStatus, example: ShoppingPlanStatus.DRAFT })
  status: ShoppingPlanStatus;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, example: null })
  convertedOrderId: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Ưu tiên cây dễ chăm' })
  notes: string | null;

  @ApiProperty({ example: 3, description: 'Tổng số dòng sản phẩm trong kế hoạch' })
  itemCount: number;

  @ApiProperty({ example: '2026-12-29T08:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-12-29T08:00:00.000Z' })
  updatedAt: Date;
}

/**
 * DTO chi tiết đầy đủ một Shopping Plan (`POST/GET/PATCH /api/v1/shopping-plans/:id`, `archive`).
 */
export class ShoppingPlanDetailResponseDto {
  @ApiProperty({ format: 'uuid', example: '90000000-0000-4000-8000-000000000001' })
  id: string;

  @ApiProperty({ example: 'Combo ban công thiếu sáng' })
  title: string;

  @ApiPropertyOptional({ type: ShoppingPlanSpaceProfileResponseDto, nullable: true })
  spaceProfile: ShoppingPlanSpaceProfile | null;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1_000_000 })
  budgetVnd: number | null;

  @ApiProperty({ enum: ShoppingPlanStatus, example: ShoppingPlanStatus.DRAFT })
  status: ShoppingPlanStatus;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, example: null })
  convertedOrderId: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'Ưu tiên cây dễ chăm' })
  notes: string | null;

  @ApiProperty({ type: [ShoppingPlanItemResponseDto] })
  items: ShoppingPlanItemResponseDto[];

  @ApiProperty({ example: '2026-12-29T08:00:00.000Z' })
  createdAt: Date;

  @ApiProperty({ example: '2026-12-29T08:00:00.000Z' })
  updatedAt: Date;
}

/**
 * DTO khối tính giá live trong `checkout-preview` (`OrderPricingService`, `BR-002`..`BR-006`).
 */
export class CheckoutPreviewPricingResponseDto {
  @ApiProperty({ example: 650_000 })
  subtotal: number;

  @ApiProperty({ example: 0 })
  shippingFee: number;

  @ApiProperty({ example: 65 })
  maxUsedPoints: number;

  @ApiProperty({ example: 0 })
  usedPoints: number;

  @ApiProperty({ example: 0 })
  discountAmount: number;

  @ApiProperty({ example: 650_000 })
  totalAmount: number;

  @ApiProperty({ example: 32 })
  earnedPoints: number;
}

/**
 * DTO chi tiết từng dòng sản phẩm trong `checkout-preview` (`FR-031`, `BR-032`).
 */
export class CheckoutPreviewItemResponseDto {
  @ApiProperty({ format: 'uuid', example: '30000000-0000-4000-8000-000000000001' })
  productId: string;

  @ApiProperty({ example: 'Cây Kim Tiền' })
  productName: string;

  @ApiProperty({ example: 650_000, description: 'Đơn giá sản phẩm hiện tại (VND)' })
  unitPrice: number;

  @ApiProperty({ example: 1 })
  quantity: number;

  @ApiProperty({ example: 8 })
  availableStock: number;

  @ApiProperty({
    enum: ShoppingPlanItemAvailabilityStatus,
    example: ShoppingPlanItemAvailabilityStatus.OK,
  })
  availabilityStatus: ShoppingPlanItemAvailabilityStatus;

  @ApiPropertyOptional({ nullable: true, example: 'Cây chịu bóng tốt' })
  rationale: string | null;

  @ApiProperty({ type: [String], example: [] })
  warnings: string[];
}

/**
 * DTO phản hồi xem trước báo giá Handoff (`GET /api/v1/shopping-plans/:id/checkout-preview`,
 * `T-405`, `FR-031`, `BR-032`, `ADR-018`, `api-specification.md` §2.12 #51).
 */
export class CheckoutPreviewResponseDto {
  @ApiProperty({ format: 'uuid', example: '90000000-0000-4000-8000-000000000001' })
  planId: string;

  @ApiProperty({ enum: ShoppingPlanStatus, example: ShoppingPlanStatus.DRAFT })
  status: ShoppingPlanStatus;

  @ApiProperty({
    example: true,
    description: 'True khi plan đang DRAFT và toàn bộ dòng sản phẩm có availabilityStatus === OK',
  })
  canCheckout: boolean;

  @ApiProperty({
    example: 'http://localhost:5173/agent/checkout/90000000-0000-4000-8000-000000000001',
    description: 'Đường dẫn Handoff sang Frontend để nạp vào giỏ hàng hiện có',
  })
  handoffUrl: string;

  @ApiProperty({ type: CheckoutPreviewPricingResponseDto })
  pricing: CheckoutPreviewPricingResponseDto;

  @ApiPropertyOptional({ type: Number, nullable: true, example: 1_000_000 })
  budgetVnd: number | null;

  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    example: true,
    description: 'True nếu totalAmount <= budgetVnd; null nếu kế hoạch không đặt ngân sách',
  })
  isWithinBudget: boolean | null;

  @ApiProperty({ type: [CheckoutPreviewItemResponseDto] })
  items: CheckoutPreviewItemResponseDto[];
}
