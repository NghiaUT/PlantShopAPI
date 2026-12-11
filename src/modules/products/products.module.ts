import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriesModule } from '../categories/categories.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminProductsController } from './admin-products.controller';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

/**
 * Module quản lý sản phẩm (`T-110` Admin CRUD & Stock Delta; mở rộng Public ở `T-111` & `T-112`).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductImage]), CategoriesModule, UploadsModule],
  controllers: [ProductsController, AdminProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
