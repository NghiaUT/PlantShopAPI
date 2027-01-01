import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CancelledBy,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
} from '../../../common/enums/database.enums';

/**
 * DTO từng dòng sản phẩm snapshot trong chi tiết đơn hàng (`T-114`, `T-203`, `FR-016`, `FR-017`, `BR-002`).
 */
export class OrderItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  productId: string;

  @ApiProperty({ example: 'Cây Trầu Bà Lá Xẻ Monstera' })
  productName: string;

  @ApiProperty({ enum: ProductType, example: ProductType.PLANT })
  productType: ProductType;

  @ApiProperty({ enum: ProductSize, nullable: true, example: ProductSize.MEDIUM })
  size: ProductSize | null;

  @ApiProperty({ example: 250000, description: 'Đơn giá snapshot (VND)' })
  unitPrice: number;

  @ApiProperty({ example: 2 })
  quantity: number;

  @ApiPropertyOptional({
    example: false,
    description: 'Cờ đánh dấu dòng sản phẩm đã được đánh giá hay chưa',
  })
  isReviewed?: boolean;
}

/**
 * DTO phần tử danh sách đơn hàng (`GET /api/v1/orders`, `T-114`, `FR-017`).
 */
export class OrderListItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  receiverName: string;

  @ApiProperty({ example: '0912345678' })
  phone: string;

  @ApiProperty({ example: '123 Đường Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh' })
  address: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.COD })
  paymentMethod: PaymentMethod;

  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PENDING })
  orderStatus: OrderStatus;

  @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.UNPAID })
  paymentStatus: PaymentStatus;

  @ApiProperty({ example: 500000, description: 'Tổng tiền hàng (VND)' })
  subtotal: number;

  @ApiProperty({ example: 0, description: 'Phí vận chuyển (VND)' })
  shippingFee: number;

  @ApiProperty({ example: 0, description: 'Số điểm Green Points đã dùng' })
  usedPoints: number;

  @ApiProperty({ example: 0, description: 'Số tiền giảm giá từ điểm thưởng (VND)' })
  discountAmount: number;

  @ApiProperty({ example: 25, description: 'Số điểm Green Points sẽ được cộng khi DELIVERED' })
  earnedPoints: number;

  @ApiProperty({ example: 500000, description: 'Tổng tiền thanh toán (VND)' })
  totalAmount: number;

  @ApiProperty({ type: String, nullable: true, example: null })
  cancelReason: string | null;

  @ApiProperty({ enum: CancelledBy, nullable: true, example: null })
  cancelledBy: CancelledBy | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true, example: null })
  paymentExpiresAt: Date | null;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    example: null,
    description: 'UUID Agent PAT đã tạo đơn (null nếu khách đặt trực tiếp qua Web JWT)',
  })
  createdByAgentTokenId: string | null;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt: Date;
}

/**
 * DTO chi tiết đơn hàng (`GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/cancel`, `T-114`, `FR-017`, `FR-018`).
 */
export class OrderDetailResponseDto extends OrderListItemResponseDto {
  @ApiProperty({ type: [OrderItemResponseDto] })
  items: OrderItemResponseDto[];
}

/**
 * DTO phản hồi khi tạo đơn hàng mới (`POST /api/v1/orders`, `T-114`, `T-206`, `FR-016`, `BR-018`).
 */
export class CreateOrderResponseDto extends OrderDetailResponseDto {
  @ApiPropertyOptional({
    type: String,
    example: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?...',
    description: 'URL thanh toán VNPay ký HMAC-SHA512 (chỉ trả duy nhất 1 lần khi tạo đơn VNPAY)',
  })
  paymentUrl?: string;
}
