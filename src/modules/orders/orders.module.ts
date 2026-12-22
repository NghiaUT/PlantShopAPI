import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdminOrdersController } from './admin-orders.controller';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderPricingService } from './services/order-pricing.service';
import { OrderStateTransitionGuard } from './services/order-state-transition.guard';
import { VnpayOrderExpiryJob } from './jobs/vnpay-order-expiry.job';
import { Review } from '../reviews/entities/review.entity';

/**
 * Module quản lý đơn hàng (`T-113` Pure Services; `T-114` Customer COD; `T-115` Admin Orders; `T-203` isReviewed; `T-208` VnpayOrderExpiryJob).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, Review])],
  controllers: [OrdersController, AdminOrdersController],
  providers: [OrdersService, OrderPricingService, OrderStateTransitionGuard, VnpayOrderExpiryJob],
  exports: [OrdersService, OrderPricingService, OrderStateTransitionGuard],
})
export class OrdersModule {}
