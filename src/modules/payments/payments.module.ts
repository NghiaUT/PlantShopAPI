import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import { OrdersModule } from '../orders/orders.module';
import { Product } from '../products/entities/product.entity';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

/**
 * Module đối soát thanh toán VNPay (`T-207`, `FR-021`, `FR-022`, `BR-023`, `BR-024`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, Product]), OrdersModule],
  controllers: [PaymentsController],
  providers: [PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}
