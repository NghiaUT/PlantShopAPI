import { ApiProperty } from '@nestjs/swagger';
import { OrderStatus, PaymentStatus } from '../../../common/enums/database.enums';

/**
 * Response DTO thô cho `GET /api/v1/payments/vnpay-ipn` (`T-207`, `FR-021`, `BR-023`).
 * Lưu ý: Endpoint này bypass `TransformResponseInterceptor` & `AllExceptionsFilter`.
 */
export class VnpayIpnResponseDto {
  @ApiProperty({ example: '00', description: 'Mã phản hồi chuẩn VNPay IPN (00|01|02|04|97|99)' })
  RspCode: string;

  @ApiProperty({ example: 'Confirm Success', description: 'Thông điệp phản hồi chuẩn VNPay IPN' })
  Message: string;
}

/**
 * Response DTO cho `GET /api/v1/payments/vnpay-return` (`T-207`, `FR-022`, `BR-024`).
 */
export class VnpayReturnResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  orderId: string;

  @ApiProperty({ example: '00', description: 'Mã phản hồi vnp_ResponseCode từ VNPay' })
  vnpResponseCode: string;

  @ApiProperty({ enum: OrderStatus, example: OrderStatus.PENDING })
  orderStatus: OrderStatus;

  @ApiProperty({ enum: PaymentStatus, example: PaymentStatus.PAID })
  paymentStatus: PaymentStatus;
}
