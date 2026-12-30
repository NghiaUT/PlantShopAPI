import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  ORDER_PLACED_BY_AGENT_EVENT,
  type OrderPlacedByAgentEvent,
} from '../../common/events/order-placed-by-agent.event';
import {
  PRODUCT_RESTOCKED_EVENT,
  type ProductRestockedEvent,
} from '../../common/events/product-restocked.event';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { Notification } from './entities/notification.entity';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { OnEvent } from '@nestjs/event-emitter';
import {
  AGENT_ORDER_PLACED_NOTIFICATION_TITLE,
  BACK_IN_STOCK_NOTIFICATION_TITLE,
  NOTIFICATION_MESSAGE_MAX_LENGTH,
} from './notifications.constants';
import { NotificationType } from '../../common/enums/database.enums';

/**
 * Service quản lý thông báo cá nhân & lắng nghe sự kiện `product.restocked`
 * (`T-205`, `US-11`, `FR-028`, `BR-015`..`BR-017`, `NFR-004`, `NFR-013`, `ADR-010`, `ADR-013`).
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,
  ) {}

  /**
   * Lấy danh sách thông báo của khách hàng hiện tại có phân trang, sắp xếp `createdAt DESC`
   * (`GET /api/v1/notifications`, `200 OK`, `FR-028`).
   */
  async findAllByUser(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<NotificationResponseDto>> {
    const { page, limit } = query;

    const [notificationsByUser, total] = await this.notificationRepository.findAndCount({
      where: {
        userId,
      },
      order: {
        createdAt: 'DESC',
        id: 'DESC',
      },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data: notificationsByUser.map((notification) => this.toNotificationDto(notification)),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Đánh dấu một thông báo của khách hàng hiện tại là đã đọc (`isRead = true`)
   * (`PATCH /api/v1/notifications/:id/read`, `200 OK`, `FR-028`, `NFR-004`, `ADR-013`).
   */
  async markAsRead(userId: string, notificationId: string): Promise<NotificationResponseDto> {
    const notification = await this.notificationRepository.findOne({
      where: { id: notificationId, userId },
    });

    if (!notification) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Không tìm thấy thông báo #${notificationId}`,
      });
    }

    if (!notification.isRead) {
      notification.isRead = true;
      const updatedNotification = await this.notificationRepository.save(notification);
      return this.toNotificationDto(updatedNotification);
    }

    return this.toNotificationDto(notification);
  }

  /**
   * Listener bất đồng bộ in-process xử lý sự kiện `product.restocked`
   * (`FR-028`, `BR-015`, `BR-016`, `BR-017`, `NFR-013`, `ADR-010`).
   */
  // (khuyên dùng `{ async: true }` để chạy bất đồng bộ in-process, không chặn response nhập kho của Admin):
  @OnEvent(PRODUCT_RESTOCKED_EVENT, { async: true })
  async handleProductRestocked(event: ProductRestockedEvent): Promise<void> {
    const message = `Sản phẩm ${event.productName} đã có hàng, hãy trở lại mua sắm ngay!`;
    try {
      // Cập nhật trong 1 round-trip, tránh được việc phải load toàn bộ userId lên RAM
      await this.notificationRepository.query(
        `
        INSERT INTO "notifications" 
          ("user_id", "type", "title", "message", "metadata", "is_read")
        SELECT "user_id", $1, $2, $3, $4::jsonb, false
        FROM "wishlists"
        WHERE
          "product_id" = $5
        `,
        [
          NotificationType.BACK_IN_STOCK,
          BACK_IN_STOCK_NOTIFICATION_TITLE,
          message.length > NOTIFICATION_MESSAGE_MAX_LENGTH ? 'Sản phẩm đã có hàng' : message,
          JSON.stringify({ productId: event.productId }),
          event.productId,
        ],
      );
      this.logger.log(`Phát thông báo có hàng trở lại cho sản phẩm ${event.productId}`);
    } catch (error) {
      this.logger.error(
        `Gặp lỗi khi tạo thông báo có hàng trở lại cho sản phẩm ${event.productId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Listener bất đồng bộ in-process xử lý sự kiện `order.placed_by_agent`
   * (`T-412`, `FR-033`, `BR-034`, `NFR-013`, `ADR-019`).
   */
  @OnEvent(ORDER_PLACED_BY_AGENT_EVENT, { async: true })
  async handleOrderPlacedByAgent(event: OrderPlacedByAgentEvent): Promise<void> {
    const rawMessage = `Token "${event.tokenName}" vừa đặt đơn hàng COD #${event.orderId} với tổng tiền ${event.totalAmount.toLocaleString('vi-VN')}đ.`;
    const message =
      rawMessage.length > NOTIFICATION_MESSAGE_MAX_LENGTH
        ? `${rawMessage.slice(0, NOTIFICATION_MESSAGE_MAX_LENGTH - 3)}...`
        : rawMessage;

    try {
      await this.notificationRepository.save({
        userId: event.userId,
        type: NotificationType.AGENT_ORDER_PLACED,
        title: AGENT_ORDER_PLACED_NOTIFICATION_TITLE,
        message,
        metadata: {
          orderId: event.orderId,
          tokenId: event.tokenId,
          tokenName: event.tokenName,
          totalAmount: event.totalAmount,
        },
        isRead: false,
      });
      this.logger.log(
        `Đã tạo thông báo AGENT_ORDER_PLACED cho đơn hàng ${event.orderId} (token ${event.tokenId})`,
      );
    } catch (error) {
      this.logger.error(
        `Gặp lỗi khi tạo thông báo AGENT_ORDER_PLACED cho đơn hàng ${event.orderId}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  /**
   * Ánh xạ `Notification` entity sang `NotificationResponseDto` (`T-205`, `FR-028`).
   */
  toNotificationDto(notification: Notification): NotificationResponseDto {
    return {
      id: notification.id,
      type: notification.type,
      title: notification.title,
      message: notification.message,
      metadata: notification.metadata,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
      updatedAt: notification.updatedAt,
    };
  }
}
