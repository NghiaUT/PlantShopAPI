import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { Product } from '../products/entities/product.entity';
import { ProductsService } from '../products/products.service';
import {
  AddWishlistResponseDto,
  RemoveWishlistResponseDto,
  WishlistItemResponseDto,
} from './dto/wishlist-response.dto';
import { Wishlist } from './entities/wishlist.entity';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';

/**
 * Service quản lý danh sách yêu thích (`T-204`, `US-11`, `FR-027`, `BR-001`, `BR-015`, `NFR-013`).
 *
 * Lưu ý phạm vi (`T-204` vs `T-205`):
 * - Task `T-204` chỉ triển khai CRUD danh sách yêu thích (`findAllByUser`, `add`, `remove`).
 * - Luồng phát sự kiện `product.restocked` & tạo thông báo `BACK_IN_STOCK` thuộc `T-205` (`NotificationsModule`);
 *   khi thông báo được phát sau này, bản ghi `wishlists` vẫn được giữ nguyên (`BR-015`).
 */
@Injectable()
export class WishlistsService {
  constructor(
    @InjectRepository(Wishlist)
    private readonly wishlistRepository: Repository<Wishlist>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly productsService: ProductsService,
  ) {}

  /**
   * Lấy danh sách sản phẩm trong wishlist của khách hàng hiện tại có phân trang
   * (`GET /api/v1/wishlists`, `FR-027`, `BR-001`, `BR-015`).
   */
  async findAllByUser(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<WishlistItemResponseDto>> {
    const { page, limit } = query;

    const [wishlists, total] = await this.wishlistRepository
      .createQueryBuilder('wishlist')
      .innerJoin('wishlist.product', 'product')
      .innerJoin('product.category', 'category')
      .select([
        'wishlist.id',
        'wishlist.productId',
        'wishlist.createdAt',
        'product.id',
        'product.categoryId',
        'product.name',
        'product.scientificName',
        'product.productType',
        'product.price',
        'product.stock',
        'product.isActive',
        'product.size',
        'product.soilType',
        'product.lightRequirement',
        'product.careLevel',
        'product.isPetFriendly',
        'product.avgRating',
        'product.ratingCount',
        'product.createdAt',
        'category.id',
        'category.isActive',
      ])
      .where('wishlist.userId = :userId', { userId })
      .orderBy('wishlist.createdAt', 'DESC')
      .addOrderBy('wishlist.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const thumbnailMap = await this.productsService.fetchPrimaryThumbnailMap(
      wishlists.map((wishlist) => wishlist.productId),
    );

    return {
      data: wishlists.map((wishlist) => ({
        id: wishlist.id,
        productId: wishlist.productId,
        isAvailable: Boolean(wishlist.product.isActive && wishlist.product.category?.isActive),
        product: this.productsService.toPublicListItemDto(
          wishlist.product,
          thumbnailMap.get(wishlist.productId),
        ),
        createdAt: wishlist.createdAt,
      })),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Thêm sản phẩm khả dụng vào wishlist của khách hàng — idempotent khi thêm trùng
   * (`POST /api/v1/wishlists/:productId`, `200 OK`, `FR-027`, `BR-001`, `BR-015`, `NFR-013`).
   */
  async add(userId: string, productId: string): Promise<AddWishlistResponseDto> {
    const isExist = await this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .where('product.id = :productId', { productId })
      .andWhere('product.isActive = true')
      .andWhere('category.isActive = true')
      .getExists();

    if (!isExist) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
        message: 'Sản phẩm hiện không khả dụng',
        details: { productId },
      });
    }

    await this.wishlistRepository
      .createQueryBuilder()
      .insert()
      .into(Wishlist)
      .values({ userId, productId })
      .orIgnore()
      .execute();

    return { added: true, productId };
  }

  /**
   * Xóa sản phẩm khỏi wishlist của khách hàng — idempotent khi mục không tồn tại
   * (`DELETE /api/v1/wishlists/:productId`, `200 OK`, `FR-027`, `BR-015`, `NFR-013`).
   */
  async remove(userId: string, productId: string): Promise<RemoveWishlistResponseDto> {
    await this.wishlistRepository.delete({ userId, productId });
    return { removed: true, productId };
  }
}
