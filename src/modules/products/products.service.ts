import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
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
  PublicProductDetailResponseDto,
  PublicProductListItemResponseDto,
  RecommendedAccessoriesResponseDto,
  RecommendedPlantResponseDto,
} from './dto/product-response.dto';
import { PublicProductsQueryDto } from './dto/public-products-query.dto';
import { RecommendPlantsDto } from './dto/recommend-plants.dto';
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
import { isForeignKeyViolation } from '../../common/utils/postgres-errors.util';
import { ProductType } from '../../common/enums/database.enums';
import {
  ProductSortOption,
  RECOMMENDED_ACCESSORIES_LIMIT,
  RECOMMENDED_PLANTS_LIMIT,
} from './products.constants';
import { PlantMatchScoringService } from './services/plant-match-scoring.service';

/**
 * Service quản lý sản phẩm & tồn kho.
 */
@Injectable()
export class ProductsService {
  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    private readonly dataSource: DataSource,
    private readonly categoriesService: CategoriesService,
    private readonly uploadsService: UploadsService,
    private readonly plantMatchScoringService: PlantMatchScoringService,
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

  /**
   * Tìm kiếm & lọc danh sách sản phẩm khả dụng cho khách (`GET /api/v1/products`, `T-111`, `FR-012`, `BR-001`, `NFR-003`, `NFR-011`).
   */
  async findAllPublic(
    query: PublicProductsQueryDto,
  ): Promise<PaginatedResponseData<PublicProductListItemResponseDto>> {
    const {
      q,
      categoryId,
      productType,
      minPrice,
      maxPrice,
      lightRequirement,
      careLevel,
      isPetFriendly,
      sort,
      page,
      limit,
    } = query;

    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'minPrice must be less than or equal to maxPrice',
        details: [
          { field: 'minPrice', message: 'minPrice must be less than or equal to maxPrice' },
        ],
      });
    }

    const qb = this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .leftJoinAndSelect('product.images', 'image')
      .where('product.isActive = true')
      .andWhere('category.isActive = true');

    if (categoryId !== undefined) {
      qb.andWhere('product.categoryId = :categoryId', { categoryId });
    }

    if (productType !== undefined) {
      qb.andWhere('product.productType = :productType', { productType });
    }

    if (minPrice !== undefined) {
      qb.andWhere('product.price >= :minPrice', { minPrice });
    }

    if (maxPrice !== undefined) {
      qb.andWhere('product.price <= :maxPrice', { maxPrice });
    }

    if (q !== undefined) {
      const normalizedQuery = normalizeVietnameseText(q);

      if (normalizedQuery) {
        const escapedQuery = escapeIlikePattern(normalizedQuery);

        qb.andWhere(`product.searchText ILIKE :q ESCAPE '\\'`, {
          q: `%${escapedQuery}%`,
        });
      }
    }

    // Nếu có bất kỳ trường thuộc tính nào không undefined, thêm vào và kiểm tra sau
    if (lightRequirement !== undefined || careLevel !== undefined || isPetFriendly !== undefined) {
      qb.andWhere('product.productType = :plantType', { plantType: ProductType.PLANT });

      if (lightRequirement !== undefined) {
        qb.andWhere('product.lightRequirement = :lightRequirement', { lightRequirement });
      }

      if (careLevel !== undefined) {
        qb.andWhere('product.careLevel = :careLevel', { careLevel });
      }

      if (isPetFriendly !== undefined) {
        qb.andWhere('product.isPetFriendly = :isPetFriendly', { isPetFriendly });
      }
    }

    // Sắp xếp theo thứ tự sort
    switch (sort) {
      case ProductSortOption.PRICE_ASC: {
        qb.orderBy('product.price', 'ASC').addOrderBy('product.createdAt', 'DESC');
        break;
      }
      case ProductSortOption.PRICE_DESC: {
        qb.orderBy('product.price', 'DESC').addOrderBy('product.createdAt', 'DESC');
        break;
      }
      case ProductSortOption.RATING_DESC: {
        qb.orderBy('product.avgRating', 'DESC').addOrderBy('product.createdAt', 'DESC');
        break;
      }
      case ProductSortOption.NEWEST:
      default: {
        qb.orderBy('product.createdAt', 'DESC');
        break;
      }
    }

    const [products, totalProducts] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    return {
      data: products.map((product) => this.toPublicListItemDto(product)),
      meta: {
        totalItems: totalProducts,
        totalPages: Math.ceil(totalProducts / limit),
        page,
        limit,
      },
    };
  }

  /**
   * Xem chi tiết sản phẩm khả dụng kèm gợi ý phụ kiện đi kèm (`GET /api/v1/products/:id`, `T-111`, `FR-013`, `BR-001`, `BR-011`, `US-12`).
   */
  async findOnePublic(id: string): Promise<PublicProductDetailResponseDto> {
    const product = await this.createActiveProductQb()
      .andWhere('product.id = :id', { id })
      .orderBy('image.sortOrder', 'ASC')
      .getOne();

    if (!product) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Product #${id} can not be found`,
      });
    }

    let pots: Product[] = [];
    let soils: Product[] = [];

    if (product.productType === ProductType.PLANT) {
      const potsQuery =
        product.size != null
          ? this.createActiveProductQb()
              .andWhere('product.productType = :productType', {
                productType: ProductType.POT,
              })
              .andWhere('product.size = :size', { size: product.size })
              .andWhere('product.stock > 0')
              .orderBy('product.avgRating', 'DESC')
              .addOrderBy('product.createdAt', 'DESC')
              .take(RECOMMENDED_ACCESSORIES_LIMIT)
              .getMany()
          : Promise.resolve<Product[]>([]);

      const soilsQuery =
        product.soilType != null
          ? this.createActiveProductQb()
              .andWhere('product.productType = :productType', {
                productType: ProductType.SOIL_FERTILIZER,
              })
              .andWhere('product.soilType = :soilType', {
                soilType: product.soilType,
              })
              .andWhere('product.stock > 0')
              .orderBy('product.avgRating', 'DESC')
              .addOrderBy('product.createdAt', 'DESC')
              .take(RECOMMENDED_ACCESSORIES_LIMIT)
              .getMany()
          : Promise.resolve<Product[]>([]);

      [pots, soils] = await Promise.all([potsQuery, soilsQuery]);
    }

    return this.toPublicDetailDto(product, {
      pots: pots.map((pot) => this.toPublicListItemDto(pot)),
      soils: soils.map((soil) => this.toPublicListItemDto(soil)),
    });
  }

  /**
   * Ánh xạ `Product` entity sang DTO phần tử danh sách công khai (`T-111`).
   */
  toPublicListItemDto(product: Product): PublicProductListItemResponseDto {
    const thumbnailKey = (product.images ?? []).reduce<ProductImage | undefined>(
      (min, img) => (!min || img.sortOrder < min.sortOrder ? img : min),
      undefined,
    )?.key;

    return {
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      scientificName: product.scientificName,
      productType: product.productType,
      price: product.price,
      stock: product.stock,
      size: product.size,
      soilType: product.soilType,
      lightRequirement: product.lightRequirement,
      careLevel: product.careLevel,
      isPetFriendly: product.isPetFriendly,
      avgRating: product.avgRating,
      ratingCount: product.ratingCount,
      thumbnailUrl: thumbnailKey ? this.uploadsService.buildPublicUrl(thumbnailKey) : null,
      createdAt: product.createdAt,
    };
  }

  /**
   * Ánh xạ `Product` entity sang DTO chi tiết công khai (`T-111`).
   */
  toPublicDetailDto(
    product: Product,
    recommendedAccessories: RecommendedAccessoriesResponseDto,
  ): PublicProductDetailResponseDto {
    return {
      id: product.id,
      categoryId: product.categoryId,
      name: product.name,
      scientificName: product.scientificName,
      description: product.description,
      productType: product.productType,
      price: product.price,
      stock: product.stock,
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
      images: [...(product.images ?? [])]
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((image) => ({
          id: image.id,
          key: image.key,
          url: this.uploadsService.buildPublicUrl(image.key),
          sortOrder: image.sortOrder,
        })),
      recommendedAccessories,
      createdAt: product.createdAt,
    };
  }

  /**
   * Gợi ý tối đa 10 cây cảnh phù hợp với điều kiện không gian sống (`POST /api/v1/products/recommend`, `T-112`, `FR-014`, `BR-001`, `BR-010`, `US-10`).
   */
  async recommendPlants(dto: RecommendPlantsDto): Promise<RecommendedPlantResponseDto[]> {
    const qb = this.createActiveProductQb()
      .andWhere('product.productType = :productType', {
        productType: ProductType.PLANT,
      })
      .andWhere('product.stock > 0');
    if (dto.hasPets === true) {
      qb.andWhere('product.isPetFriendly = true');
    }
    const candidates = await qb.getMany();

    // Gọi PlantMatchScoringService để chấm điểm
    const matchingPlants = this.plantMatchScoringService.rankPlants(
      candidates,
      dto,
      RECOMMENDED_PLANTS_LIMIT,
    );

    return matchingPlants.map((matchingPlant) => ({
      ...this.toPublicListItemDto(matchingPlant.plant),
      wateringIntervalDays: matchingPlant.plant.wateringIntervalDays,
      matchScore: matchingPlant.matchScore,
      reasons: matchingPlant.reasons,
      warnings: matchingPlant.warnings,
    }));
  }

  private createActiveProductQb() {
    return this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .leftJoinAndSelect('product.images', 'image')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('category.isActive = :categoryActive', { categoryActive: true });
  }
}
