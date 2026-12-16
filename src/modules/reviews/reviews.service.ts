import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { Product } from '../products/entities/product.entity';
import { AdminReviewsQueryDto } from './dto/admin-reviews-query.dto';
import { CreateReviewDto } from './dto/create-review.dto';
import {
  AdminReviewListItemResponseDto,
  PublicReviewItemResponseDto,
  ReviewResponseDto,
} from './dto/review-response.dto';
import { UpdateReviewStatusDto } from './dto/update-review-status.dto';
import { Review } from './entities/review.entity';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { OrderStatus, ReviewStatus } from '../../common/enums/database.enums';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { OrderItem } from '../orders/entities/order-item.entity';
import { isUniqueKeyViolation } from '../../common/utils/postgres-errors.util';

/**
 * Service quản lý đánh giá sản phẩm phía Public, Customer và Admin
 * (`T-202`, `FR-024`..`FR-026`, `BR-001`, `BR-012`..`BR-014`, `NFR-004`, `NFR-010`, `NFR-013`, `ADR-008`).
 */
@Injectable()
export class ReviewsService {
  constructor(
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Xem danh sách đánh giá công khai (`VISIBLE`) của một sản phẩm khả dụng (`FR-024`, `BR-001`, `BR-014`).
   */
  async findPublicByProduct(
    productId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResponseData<PublicReviewItemResponseDto>> {
    const product = await this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .where('product.id = :productId', { productId })
      .andWhere('product.isActive = true')
      .andWhere('category.isActive = true')
      .getOne();

    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Không tìm thấy product #${productId}`,
      });
    }

    const [reviews, total] = await this.reviewRepository
      .createQueryBuilder('review')
      .innerJoin('review.user', 'user')
      .where('review.productId = :productId', { productId })
      .andWhere('review.status = :status', { status: ReviewStatus.VISIBLE })
      .addSelect(['user.id', 'user.fullName'])
      .orderBy('review.createdAt', 'DESC')
      .skip((query.page - 1) * query.limit)
      .take(query.limit)
      .getManyAndCount();

    return {
      data: reviews.map((review) => this.toPublicReviewItemResponseDto(review)),
      meta: createPaginationMeta(total, query.page, query.limit),
    };
  }

  /**
   * Khách hàng tạo đánh giá cho một `orderItemId` thuộc đơn `DELIVERED` của mình (`FR-025`, `BR-012`, `BR-013`, `NFR-010`).
   * Out-of-Scope V1: Khách hàng không được sửa hoặc xóa review sau khi tạo (`BR-012`).
   */
  async create(userId: string, dto: CreateReviewDto): Promise<ReviewResponseDto> {
    const review = await this.dataSource.transaction(async (manager) => {
      const orderItem = await manager
        .getRepository(OrderItem)
        .findOne({ where: { id: dto.orderItemId }, relations: { order: true } });

      if (!orderItem || orderItem.order.userId !== userId) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.ORDER_ITEM_NOT_FOUND,
          message: 'orderItemId không tồn tại hoặc thuộc đơn của user khác',
        });
      }

      if (orderItem.order.orderStatus !== OrderStatus.DELIVERED) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.ORDER_NOT_DELIVERED,
          message: 'Không thể đánh giá đơn chưa được giao',
        });
      }

      const productId = orderItem.productId;

      // Select khóa dòng product FOR UPDATE
      await this.lockProductRow(manager, productId);

      if (
        (await manager.getRepository(Review).findOneBy({ orderItemId: dto.orderItemId })) !== null
      ) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.REVIEW_ALREADY_EXISTS,
          message: 'Đã tồn tại đánh giá cho orderItem này.',
        });
      }

      // bọc trycatch để bắt lỗi
      try {
        const review = await manager.getRepository(Review).save({
          userId,
          productId,
          orderItemId: dto.orderItemId,
          rating: dto.rating,
          tags: dto.tags ?? [],
          comment: dto.comment ?? null,
          status: ReviewStatus.VISIBLE,
        });

        await this.recalculateProductRating(manager, productId);

        return review;
      } catch (error) {
        if (isUniqueKeyViolation(error)) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: ERROR_CODES.REVIEW_ALREADY_EXISTS,
            message: 'Đã tồn tại đánh giá cho orderItem này.',
          });
        }
        throw error;
      }
    });
    return this.toReviewResponseDto(review);
  }

  /**
   * Admin xem danh sách toàn bộ đánh giá kèm lọc `status`, `productId` và phân trang (`FR-026`).
   */
  async findAllAdmin(
    query: AdminReviewsQueryDto,
  ): Promise<PaginatedResponseData<AdminReviewListItemResponseDto>> {
    const { status, productId, page, limit } = query;

    const qb = this.reviewRepository
      .createQueryBuilder('review')
      .innerJoin('review.user', 'user')
      .addSelect(['user.id', 'user.fullName']);

    if (status) {
      qb.where('review.status = :status', { status });
    }

    if (productId) {
      qb.andWhere('review.productId = :productId', { productId });
    }

    const [reviews, total] = await qb
      .orderBy('review.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return {
      data: reviews.map((review) => ({
        ...this.toReviewResponseDto(review),
        author: { fullName: review.user.fullName },
      })),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Admin chuyển trạng thái review giữa `VISIBLE` và `HIDDEN` (idempotent — `FR-026`, `BR-013`, `NFR-010`, `NFR-013`).
   */
  async updateStatusByAdmin(id: string, dto: UpdateReviewStatusDto): Promise<ReviewResponseDto> {
    const review = await this.dataSource.transaction(async (manager) => {
      const review = await manager.getRepository(Review).findOne({ where: { id } });

      if (!review) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không thể tìm thấy review #${id}`,
        });
      }

      if (review.status === dto.status) return review;

      await this.lockProductRow(manager, review.productId);

      const [updatedReviews]: [Review[]] = await manager.query(
        `
          UPDATE "reviews"
          SET
            "status" = $1,
            "updated_at" = NOW()
          WHERE "id" = $2
            AND "status" <> $1
          RETURNING
            "id",
            "user_id" AS "userId",
            "product_id" AS "productId",
            "order_item_id" AS "orderItemId",
            "rating",
            "comment",
            "tags",
            "status",
            "created_at" AS "createdAt",
            "updated_at" AS "updatedAt"
        `,
        [dto.status, id],
      );

      if (updatedReviews.length === 1) {
        await this.recalculateProductRating(manager, review.productId);
      }

      return updatedReviews[0] ?? { ...review, status: dto.status };
    });

    return this.toReviewResponseDto(review);
  }

  /**
   * Helper tính toán và cập nhật rating cho product trong một transaction
   * @param manager
   * @param productId
   */
  private async recalculateProductRating(manager: EntityManager, productId: string): Promise<void> {
    const [result] = await manager.query<Array<{ rating_count: string; avg_rating: string }>>(
      `
        SELECT
          COUNT(*)::int AS rating_count,
          COALESCE(AVG("rating"), 0)::float8 AS avg_rating
        FROM "reviews"
        WHERE "product_id" = $1
          AND "status" = 'VISIBLE'
    `,
      [productId],
    );

    const ratingCount = Number(result.rating_count);
    const rawAvg = Number(result.avg_rating);

    const avgRating = ratingCount === 0 ? 0 : Math.round(rawAvg * 100) / 100;

    await manager.update(Product, productId, {
      avgRating,
      ratingCount,
    });
  }

  /**
   * Helper chuyển đổi review thành ReviewResponseDto
   * @param review
   * @returns ReviewResponseDto object
   */
  private toReviewResponseDto(review: Review): ReviewResponseDto {
    return {
      id: review.id,
      userId: review.userId,
      productId: review.productId,
      orderItemId: review.orderItemId,
      rating: review.rating,
      comment: review.comment,
      tags: review.tags,
      status: review.status,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
    };
  }

  /**
   * Helper chuyển đổi review thành PublicReviewItemResponseDto
   * @param review
   * @returns
   */
  private toPublicReviewItemResponseDto(review: Review): PublicReviewItemResponseDto {
    return {
      id: review.id,
      productId: review.productId,
      rating: review.rating,
      comment: review.comment,
      tags: review.tags,
      author: { fullName: review.user.fullName },
      createdAt: review.createdAt,
    };
  }

  /**
   * Helper giúp khóa dòng product trong một transaction
   */
  private async lockProductRow(manager: EntityManager, productId: string): Promise<Product | null> {
    return await manager
      .getRepository(Product)
      .findOne({ where: { id: productId }, lock: { mode: 'pessimistic_write' } });
  }
}
