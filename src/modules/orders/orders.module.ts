import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { OrderPricingService } from './services/order-pricing.service';
import { OrderStateTransitionGuard } from './services/order-state-transition.guard';

/**
 * Module quản lý đơn hàng (`T-113` Pure Services; `T-114` Customer COD; `T-115` Admin Orders).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem])],
  controllers: [OrdersController],
  providers: [OrdersService, OrderPricingService, OrderStateTransitionGuard],
  exports: [OrdersService, OrderPricingService, OrderStateTransitionGuard],
})
export class OrdersModule {}
