import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryFailedError, Repository } from 'typeorm';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { CategoriesService } from '../categories/categories.service';
import { UploadsService } from '../uploads/uploads.service';
import { AdjustProductStockDto } from './dto/adjust-product-stock.dto';
import { AdminProductsQueryDto } from './dto/admin-products-query.dto';
import { CreateProductDto } from './dto/create-product.dto';
import {
  AdjustProductStockResponseDto,
  AdminProductListItemResponseDto,
  AdminProductResponseDto,
} from './dto/product-response.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { ProductImage } from './entities/product-image.entity';
import { Product } from './entities/product.entity';
import {
  escapeIlikePattern,
  normalizeVietnameseText,
} from '../../common/utils/vietnamese-text.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  buildProductSearchText,
  validateAndNormalizeCreateAttributes,
  validateAndNormalizeUpdateAttributes,
} from './utils/product-attributes.util';

/**
 * Service quản lý sản phẩm & tồn kho cho Admin (`T-110`, `FR-015`, `BR-009`, `NFR-007`, `NFR-009`, `NFR-011`).
 *
 * Lưu ý phạm vi:
 * - Các luồng Public (`GET /products`, `GET /products/:id`, `POST /products/recommend`) sẽ mở rộng ở `T-111` và `T-112`.
 * - Không có xóa cứng sản phẩm (Out-of-Scope V1); ẩn sản phẩm bằng `isActive = false`.
 */
@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly dataSource: DataSource,
    private readonly categoriesService: CategoriesService,
    private readonly uploadsService: UploadsService,
  ) {}

  /**
   * Danh sách toàn bộ sản phẩm cho Admin, bao gồm cả đang ẩn (`GET /api/v1/admin/products`, `FR-015`, `NFR-011`).
   */
  async findAllAdmin(
    query: AdminProductsQueryDto,
  ): Promise<PaginatedResponseData<AdminProductListItemResponseDto>> {
    const queryBuilder = this.productRepository
      .createQueryBuilder('product')
      .leftJoinAndSelect('product.images', 'image');
    const { isActive, categoryId, productType, q, limit, page } = query;

    if (isActive !== undefined)
      queryBuilder.andWhere('product.isActive = :isActive', { isActive: isActive });

    if (productType)
      queryBuilder.andWhere('product.productType = :productType', { productType: productType });

    if (categoryId) queryBuilder.andWhere('product.categoryId = :categoryId', { categoryId });

    if (q) {
      const normalizedQuery = normalizeVietnameseText(q);

      if (normalizedQuery) {
        const escapedQuery = escapeIlikePattern(normalizedQuery);

        queryBuilder.andWhere(`product.searchText ILIKE :q ESCAPE '\\'`, {
          q: `%${escapedQuery}%`,
        });
      }
    }

    // Phân trang và sorting
    queryBuilder
      .orderBy('product.createdAt', 'DESC')
      .addOrderBy('image.sortOrder', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [products, totalProduct] = await queryBuilder.getManyAndCount();

    return {
      data: products.map((product) => this.toAdminListItemDto(product)),
      meta: {
        totalItems: totalProduct,
        totalPages: Math.ceil(totalProduct / limit),
        page,
        limit,
      },
    };
  }

  /**
   * Chi tiết sản phẩm bất kỳ cho Admin, kể cả không khả dụng (`GET /api/v1/admin/products/:id`, `FR-015`).
   */
  async findOneAdmin(id: string): Promise<AdminProductResponseDto> {
    const product = await this.productRepository.findOne({
      where: { id },
      relations: { images: true },
    });

    if (!product)
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Product #${id} can not be found`,
      });
    return this.toAdminDetailDto(product);
  }

  /**
   * Tạo mới sản phẩm cho Admin (`POST /api/v1/admin/products`, `FR-015`, `BR-009`, `NFR-007`).
   */
  async create(dto: CreateProductDto): Promise<AdminProductResponseDto> {
    const category = await this.categoriesService.findById(dto.categoryId);

    if (!category) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Category #${dto.categoryId} cannot be found`,
      });
    }

    const normalizedAttrs = validateAndNormalizeCreateAttributes(dto);

    // Kiểm tra tất cả ảnh có nằm trên volume chưa
    // Chưa có cơ chế roll-back xóa tất cả file ảnh mồ côi
    // Sẽ thêm vào ở các phase sau
    const imageExists = await Promise.all(
      dto.imageKeys.map((key) => this.uploadsService.productImageExists(key)),
    );

    if (imageExists.some((exists) => !exists))
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.INVALID_IMAGE_KEY,
        message: 'One or more image keys are invalid',
      });

    const searchText = buildProductSearchText(dto.name, normalizedAttrs.scientificName);

    const { imageKeys, ...productFields } = dto;

    try {
      const newProduct = await this.dataSource.transaction(async (manager) => {
        const productRepositoryTransaction = manager.getRepository(Product);
        const productImageRepositoryTransaction = manager.getRepository(ProductImage);

        const product = await productRepositoryTransaction.save({
          ...productFields,
          ...normalizedAttrs,
          searchText,
          stock: 0,
          isActive: dto.isActive ?? true,
        });

        const images = await productImageRepositoryTransaction.save(
          imageKeys.map((key, index) => ({
            key,
            productId: product.id,
            sortOrder: index,
          })),
        );

        return { ...product, images };
      });

      return this.toAdminDetailDto(newProduct);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Category #${dto.categoryId} cannot be found`,
        });
      }
      throw error;
    }
  }

  /**
   * Cập nhật thông tin sản phẩm cho Admin (`PATCH /api/v1/admin/products/:id`, `FR-015`, `BR-009`, `NFR-007`).
   */
  async update(id: string, dto: UpdateProductDto): Promise<AdminProductResponseDto> {
    const product = await this.productRepository.findOne({ where: { id } });
    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Product #${id} can not be found`,
      });
    }

    const normalizedAttrs = validateAndNormalizeUpdateAttributes(product.productType, dto);

    if (dto.categoryId !== undefined) {
      if (!(await this.categoriesService.findById(dto.categoryId))) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Category #${dto.categoryId} can not be found`,
        });
      }
    }

    if (dto.imageKeys !== undefined) {
      const imageExists = await Promise.all(
        dto.imageKeys.map((key) => this.uploadsService.productImageExists(key)),
      );

      if (imageExists.some((exists) => !exists))
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.INVALID_IMAGE_KEY,
          message: 'One or more image keys are invalid',
        });
    }

    const updatePayload: Partial<Product> = { ...normalizedAttrs };
    if (dto.categoryId !== undefined) updatePayload.categoryId = dto.categoryId;
    if (dto.name !== undefined) updatePayload.name = dto.name;
    if (dto.description !== undefined) updatePayload.description = dto.description;
    if (dto.price !== undefined) updatePayload.price = dto.price;
    if (dto.isActive !== undefined) updatePayload.isActive = dto.isActive;

    if (dto.name !== undefined || 'scientificName' in normalizedAttrs) {
      const nextName = dto.name ?? product.name;
      const nextScientificName =
        'scientificName' in normalizedAttrs
          ? normalizedAttrs.scientificName
          : product.scientificName;
      updatePayload.searchText = buildProductSearchText(nextName, nextScientificName);
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const productRepositoryTransaction = manager.getRepository(Product);
        const productImageRepositoryTransaction = manager.getRepository(ProductImage);

        if (Object.keys(updatePayload).length > 0) {
          await productRepositoryTransaction.update(id, updatePayload);
        }

        if (dto.imageKeys !== undefined) {
          await productImageRepositoryTransaction.delete({ productId: id });
          await productImageRepositoryTransaction.save(
            dto.imageKeys.map((key, index) => ({
              key,
              productId: id,
              sortOrder: index,
            })),
          );
        }
      });
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Category #${dto.categoryId} can not be found`,
        });
      }
      throw error;
    }

    return this.findOneAdmin(id);
  }

  /**
   * Điều chỉnh tồn kho nguyên tử theo `delta` (`PATCH /api/v1/admin/products/:id/stock`, `FR-015`, `NFR-009`, `ADR-006`).
   */
  async adjustStock(
    id: string,
    dto: AdjustProductStockDto,
  ): Promise<AdjustProductStockResponseDto> {
    const claimResult = await this.dataSource
      .createQueryBuilder()
      .update(Product)
      .set({ stock: () => '"stock" + :delta' })
      .where('id = :id', { id })
      .andWhere('stock + :delta >= 0', { delta: dto.delta })
      .setParameter('delta', dto.delta)
      .returning('id, stock')
      .execute();
    const rows = claimResult.raw as Array<{ id: string; stock: number }>;
    const updated = rows[0];
    if (!claimResult.affected || !updated) {
      if (!(await this.productRepository.findOne({ where: { id } }))) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Product #${id} can not be found`,
        });
      } else {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.STOCK_WOULD_BE_NEGATIVE,
          message: 'Stock would be negative',
        });
      }
    }
    // Ghi chú cho Phase 2 (`T-205`, `FR-028`, `BR-016`): sau khi transaction commit, nếu `oldStock === 0 && newStock > 0` và sản phẩm khả dụng sẽ phát sự kiện nội bộ `product.restocked` (chưa cài ở P1).
    return { id: updated.id, stock: updated.stock };
  }

  /**
   * Ánh xạ `Product` entity sang DTO phần tử danh sách cho Admin (`T-110`).
   */
  toAdminListItemDto(product: Product): AdminProductListItemResponseDto {
    // Sort danh sách ảnh lấy ảnh có sort order nhỏ nhất
    const thumbnail = (product.images ?? []).reduce<ProductImage | undefined>(
      (min, img) => (!min || img.sortOrder < min.sortOrder ? img : min),
      undefined,
    );
    const thumbnailKey = thumbnail?.key;
    return {
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      scientificName: product.scientificName,
      productType: product.productType,
      price: product.price,
      stock: product.stock,
      isActive: product.isActive,
      size: product.size,
      soilType: product.soilType,
      lightRequirement: product.lightRequirement,
      careLevel: product.careLevel,
      isPetFriendly: product.isPetFriendly,
      avgRating: product.avgRating,
      ratingCount: product.ratingCount,
      thumbnailUrl: thumbnailKey ? this.uploadsService.buildPublicUrl(thumbnailKey) : null,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  /**
   * Ánh xạ `Product` entity sang DTO chi tiết cho Admin (`T-110`).
   */
  toAdminDetailDto(product: Product): AdminProductResponseDto {
    const imageResponseDto = [...(product.images ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((productImage) => ({
        id: productImage.id,
        key: productImage.key,
        url: this.uploadsService.buildPublicUrl(productImage.key),
        sortOrder: productImage.sortOrder,
      }));
    return {
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      scientificName: product.scientificName,
      description: product.description,
      productType: product.productType,
      price: product.price,
      stock: product.stock,
      isActive: product.isActive,
      size: product.size,
      soilType: product.soilType,
      lightRequirement: product.lightRequirement,
      wateringIntervalDays: product.wateringIntervalDays,
      careLevel: product.careLevel,
      isPetFriendly: product.isPetFriendly,
      toxicityNote: product.toxicityNote,
      careTips: product.careTips,
      avgRating: product.avgRating,
      ratingCount: product.ratingCount,
      images: imageResponseDto,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    error instanceof QueryFailedError && (error.driverError as { code?: string })?.code === '23503'
  );
}
