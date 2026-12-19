import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Wishlist } from '../wishlists/entities/wishlist.entity';
import { Notification } from './entities/notification.entity';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Module quản lý thông báo cá nhân & listener sự kiện `product.restocked`
 * (`T-205`, `US-11`, `FR-028`, `BR-016`, `BR-017`, `NFR-013`, `ADR-010`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Notification, Wishlist])],
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
