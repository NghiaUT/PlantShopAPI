import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Product } from '../products/entities/product.entity';
import { AdminReviewsController } from './admin-reviews.controller';
import { Review } from './entities/review.entity';
import { ProductReviewsController } from './product-reviews.controller';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

/**
 * Module quản lý đánh giá sản phẩm (`T-202`, `FR-024`..`FR-026`, `US-13`, `US-18`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Review, Product, OrderItem])],
  controllers: [ProductReviewsController, ReviewsController, AdminReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
