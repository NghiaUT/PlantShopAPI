import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  PRODUCT_RESTOCKED_EVENT,
  type ProductRestockedEvent,
} from '../../common/events/product-restocked.event';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { Wishlist } from '../wishlists/entities/wishlist.entity';
import { NotificationResponseDto } from './dto/notification-response.dto';
import { Notification } from './entities/notification.entity';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { OnEvent } from '@nestjs/event-emitter';
import {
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
    @InjectRepository(Wishlist)
    private readonly wishlistRepository: Repository<Wishlist>,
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
        message: `Không tìm thấy notification #${notificationId}`,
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
    try {
      const wishlists = await this.wishlistRepository
        .createQueryBuilder('wishlist')
        .where('wishlist.productId = :productId', { productId: event.productId })
        .select('wishlist.userId', 'userId')
        .getRawMany<{ userId: string }>();

      const userIdsToNotify = Array.from(new Set(wishlists.map((wishlist) => wishlist.userId)));

      if (userIdsToNotify.length === 0) return;

      const message = `Sản phẩm ${event.productName} đã có hàng, hãy trở lại mua sắm ngay tại ... (thêm đường link frontend vào sau)!`;

      const payload: Partial<Notification>[] = userIdsToNotify.map((userId) => ({
        userId,
        type: NotificationType.BACK_IN_STOCK,
        title: BACK_IN_STOCK_NOTIFICATION_TITLE,
        message: message.length > NOTIFICATION_MESSAGE_MAX_LENGTH ? 'Sản phẩm đã có hàng' : message,
        metadata: { productId: event.productId },
        isRead: false,
      }));

      if (payload.length > 0) {
        await this.notificationRepository
          .createQueryBuilder()
          .insert()
          .into(Notification)
          .values(payload)
          .execute();
      }
    } catch (error) {
      this.logger.error(
        'Gặp lỗi khi tạo thông báo hoàn kho cho người dùng',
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
