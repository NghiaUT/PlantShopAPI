import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType } from '../../../common/enums/database.enums';
import {
  BACK_IN_STOCK_NOTIFICATION_TITLE,
  NOTIFICATION_MESSAGE_MAX_LENGTH,
  NOTIFICATION_TITLE_MAX_LENGTH,
} from '../notifications.constants';

/**
 * DTO cấu trúc `metadata` của thông báo (`T-205`, `FR-028`, `docs/architecture/data-model.md` §4.2).
 */
export class NotificationMetadataDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'UUID sản phẩm có hàng trở lại (được gắn khi `type = BACK_IN_STOCK`)',
  })
  productId?: string;
}

/**
 * DTO phản hồi cho từng bản ghi thông báo (`GET /api/v1/notifications`, `PATCH /api/v1/notifications/:id/read`,
 * `T-205`, `US-11`, `FR-028`, `docs/architecture/api-specification.md` §2.10).
 */
export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid', description: 'UUID thông báo' })
  id: string;

  @ApiProperty({
    enum: NotificationType,
    example: NotificationType.BACK_IN_STOCK,
    description: 'Loại thông báo',
  })
  type: NotificationType;

  @ApiProperty({
    example: BACK_IN_STOCK_NOTIFICATION_TITLE,
    maxLength: NOTIFICATION_TITLE_MAX_LENGTH,
    description: 'Tiêu đề thông báo',
  })
  title: string;

  @ApiProperty({
    example: 'Sản phẩm "Cây Trầu Bà Lá Xẻ" đã có hàng trở lại.',
    maxLength: NOTIFICATION_MESSAGE_MAX_LENGTH,
    description: 'Nội dung chi tiết thông báo',
  })
  message: string;

  @ApiProperty({
    type: () => NotificationMetadataDto,
    description: 'Metadata đi kèm thông báo (ví dụ `{ productId }`)',
  })
  metadata: NotificationMetadataDto;

  @ApiProperty({ example: false, description: 'Trạng thái đã đọc' })
  isRead: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Thời điểm tạo thông báo (UTC)',
  })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Thời điểm cập nhật gần nhất (UTC)',
  })
  updatedAt: Date;
}
