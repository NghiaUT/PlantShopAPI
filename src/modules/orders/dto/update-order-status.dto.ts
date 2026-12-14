import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { OrderStatus } from '../../../common/enums/database.enums';
import { ORDER_CANCEL_REASON_MAX_LENGTH } from '../orders.constants';

/**
 * DTO cập nhật trạng thái đơn hàng phía Admin (`PATCH /api/v1/admin/orders/:id/status`, `T-115`, `FR-019`, `BR-020`..`BR-022`).
 *
 * Lưu ý:
 * - Admin KHÔNG được set `paymentStatus` trực tiếp qua API (`BR-020`); cố ý không khai báo trường này
 *   để global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })` tự chặn `400 VALIDATION_ERROR`.
 * - Khi `status === CANCELLED`, `cancelReason` bắt buộc phải có và không được rỗng sau khi trim (`FR-019`, `BR-021`).
 */
export class UpdateOrderStatusDto {
  @ApiProperty({
    enum: OrderStatus,
    example: OrderStatus.CONFIRMED,
    description:
      'Trạng thái đơn hàng đích theo State Machine BR-022 (Admin không được set paymentStatus trực tiếp)',
  })
  @IsEnum(OrderStatus)
  status: OrderStatus;

  @ApiPropertyOptional({
    example: 'Khách hẹn giao nhiều lần không nhận hàng',
    maxLength: ORDER_CANCEL_REASON_MAX_LENGTH,
    description: 'Lý do hủy đơn (bắt buộc và không được rỗng khi status = CANCELLED)',
  })
  @ValidateIf(
    (dto: UpdateOrderStatusDto) =>
      dto.status === OrderStatus.CANCELLED || dto.cancelReason !== undefined,
  )
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_CANCEL_REASON_MAX_LENGTH)
  cancelReason?: string;
}
