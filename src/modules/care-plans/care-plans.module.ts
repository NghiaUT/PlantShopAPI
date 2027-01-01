import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { CarePlansController } from './care-plans.controller';
import { CarePlansService } from './care-plans.service';
import { CareLog } from './entities/care-log.entity';
import { CarePlan } from './entities/care-plan.entity';
import { CareScheduleService } from './services/care-schedule.service';

/**
 * Module quản lý Lịch chăm sóc cây Pull-based (`T-410`, `FR-034`, `BR-035`, `BR-036`, `ADR-016`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([CarePlan, CareLog, Product, OrderItem])],
  controllers: [CarePlansController],
  providers: [CareScheduleService, CarePlansService],
  exports: [CareScheduleService],
})
export class CarePlansModule {}
