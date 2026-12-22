import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product } from '../products/entities/product.entity';
import { ProductsModule } from '../products/products.module';
import { Wishlist } from './entities/wishlist.entity';
import { WishlistsController } from './wishlists.controller';
import { WishlistsService } from './wishlists.service';

/**
 * Module quản lý danh sách yêu thích (`T-204`, `US-11`, `FR-027`, `BR-015`).
 *
 * Lưu ý:
 * - Import `ProductsModule` để tái sử dụng `ProductsService.toPublicListItemDto` khi ánh xạ item wishlist.
 * - Export `WishlistsService` để các module Phase 2 (`NotificationsModule` ở `T-205`) có thể tái sử dụng khi cần.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Wishlist, Product]), ProductsModule],
  controllers: [WishlistsController],
  providers: [WishlistsService],
  exports: [WishlistsService],
})
export class WishlistsModule {}
