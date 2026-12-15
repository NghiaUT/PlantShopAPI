import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CategoriesModule } from '../categories/categories.module';
import { UploadsModule } from '../uploads/uploads.module';
import { AdminProductsController } from './admin-products.controller';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';
import { PlantMatchScoringService } from './services/plant-match-scoring.service';

/**
 * Module quản lý sản phẩm (`T-110` Admin CRUD & Stock Delta; `T-111` Public Search/Filter/Detail; `T-112` Plant Recommendations).
 */
@Module({
  imports: [TypeOrmModule.forFeature([Product, ProductImage]), CategoriesModule, UploadsModule],
  controllers: [ProductsController, AdminProductsController],
  providers: [ProductsService, PlantMatchScoringService],
  exports: [ProductsService],
})
export class ProductsModule {}
