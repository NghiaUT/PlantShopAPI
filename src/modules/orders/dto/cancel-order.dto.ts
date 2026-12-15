import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { ORDER_CANCEL_REASON_MAX_LENGTH } from '../orders.constants';

/**
 * DTO hủy đơn hàng phía khách hàng (`PATCH /api/v1/orders/:id/cancel`, `T-114`, `FR-018`, `BR-021`).
 *
 * Lưu ý: `cancelReason` là tùy chọn với khách hàng; nếu chuỗi rỗng sau khi trim sẽ chuẩn hóa thành `null` ở service.
 */
export class CancelOrderDto {
  @ApiPropertyOptional({
    example: 'Đổi ý không muốn mua nữa',
    maxLength: ORDER_CANCEL_REASON_MAX_LENGTH,
    description: 'Lý do hủy đơn (tùy chọn với khách hàng)',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(ORDER_CANCEL_REASON_MAX_LENGTH)
  cancelReason?: string;
}
