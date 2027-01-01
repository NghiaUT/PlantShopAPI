import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdersModule } from '../orders/orders.module';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { ShoppingPlanItem } from './entities/shopping-plan-item.entity';
import { ShoppingPlan } from './entities/shopping-plan.entity';
import { ShoppingPlansController } from './shopping-plans.controller';
import { ShoppingPlansService } from './shopping-plans.service';

/**
 * Module quản lý Kế hoạch mua sắm (`Shopping Plans`) & Xem trước báo giá Handoff
 * (`T-405`, `US-21`, `FR-031`, `BR-032`, `ADR-018`).
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([ShoppingPlan, ShoppingPlanItem, Product, User]),
    OrdersModule,
  ],
  controllers: [ShoppingPlansController],
  providers: [ShoppingPlansService],
  exports: [ShoppingPlansService],
})
export class ShoppingPlansModule {}
