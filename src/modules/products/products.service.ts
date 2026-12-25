import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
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
  ProductImageResponseDto,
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
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  PRODUCT_RESTOCKED_EVENT,
  ProductRestockedEvent,
} from '../../common/events/product-restocked.event';

const ADMIN_PRODUCT_LIST_SELECT = [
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
  'product.updatedAt',
];

const PUBLIC_PRODUCT_LIST_SELECT = [
  'product.id',
  'product.categoryId',
  'product.name',
  'product.scientificName',
  'product.productType',
  'product.price',
  'product.stock',
  'product.size',
  'product.soilType',
  'product.lightRequirement',
  'product.careLevel',
  'product.isPetFriendly',
  'product.avgRating',
  'product.ratingCount',
  'product.createdAt',
];

/**
 * Service quản lý sản phẩm & tồn kho.
 */
@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(ProductImage)
    private readonly productImageRepository: Repository<ProductImage>,
    private readonly dataSource: DataSource,
    private readonly categoriesService: CategoriesService,
    private readonly uploadsService: UploadsService,
    private readonly plantMatchScoringService: PlantMatchScoringService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Danh sách toàn bộ sản phẩm cho Admin, bao gồm cả đang ẩn (`GET /api/v1/admin/products`, `FR-015`, `NFR-011`).
   */
  async findAllAdmin(
    query: AdminProductsQueryDto,
  ): Promise<PaginatedResponseData<AdminProductListItemResponseDto>> {
    const queryBuilder = this.productRepository
      .createQueryBuilder('product')
      .select(ADMIN_PRODUCT_LIST_SELECT);
    const { isActive, categoryId, productType, q, limit, page } = query;

    if (isActive !== undefined)
      queryBuilder.andWhere('product.isActive = :isActive', { isActive: isActive });

    if (productType)
      queryBuilder.andWhere('product.productType = :productType', { productType: productType });

    if (categoryId) queryBuilder.andWhere('product.categoryId = :categoryId', { categoryId });

    this.applySearchFilter(q, queryBuilder);

    // Phân trang và sorting
    queryBuilder
      .orderBy('product.createdAt', 'DESC')
      .addOrderBy('product.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [products, totalProduct] = await queryBuilder.getManyAndCount();
    const thumbnailMap = await this.fetchPrimaryThumbnailMap(products.map((product) => product.id));

    return {
      data: products.map((product) =>
        this.toAdminListItemDto(product, thumbnailMap.get(product.id)),
      ),
      meta: createPaginationMeta(totalProduct, page, limit),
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
        message: `Không tìm thấy sản phẩm #${id}`,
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
        message: `Không tìm thấy danh mục #${dto.categoryId}`,
      });
    }

    const normalizedAttrs = validateAndNormalizeCreateAttributes(dto);

    // Kiểm tra tất cả ảnh có nằm trên volume chưa
    // Chưa có cơ chế roll-back xóa tất cả file ảnh mồ côi
    // Sẽ thêm vào ở các phase sau
    await this.assertImageKeysExist(dto.imageKeys);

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
          message: `Không tìm thấy danh mục #${dto.categoryId}`,
        });
      }
      throw error;
    }
  }

  /**
   * Cập nhật thông tin sản phẩm cho Admin (`PATCH /api/v1/admin/products/:id`, `FR-015`, `BR-009`, `NFR-007`).
   */
  async update(id: string, dto: UpdateProductDto): Promise<AdminProductResponseDto> {
    if (dto.categoryId !== undefined) {
      if (!(await this.categoriesService.findById(dto.categoryId))) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không tìm thấy danh mục #${dto.categoryId}`,
        });
      }
    }

    if (dto.imageKeys !== undefined) {
      await this.assertImageKeysExist(dto.imageKeys);
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        const productRepositoryTransaction = manager.getRepository(Product);
        const productImageRepositoryTransaction = manager.getRepository(ProductImage);

        const product = await productRepositoryTransaction.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!product) {
          throw new AppException({
            statusCode: HttpStatus.NOT_FOUND,
            errorCode: ERROR_CODES.NOT_FOUND,
            message: `Không tìm thấy sản phẩm #${id}`,
          });
        }

        const normalizedAttrs = validateAndNormalizeUpdateAttributes(product.productType, dto);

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

        if (Object.keys(updatePayload).length === 0 && dto.imageKeys === undefined) {
          return;
        }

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
          message: `Không tìm thấy danh mục #${dto.categoryId}`,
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
          message: `Không tìm thấy sản phẩm #${id}`,
        });
      } else {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.STOCK_WOULD_BE_NEGATIVE,
          message: 'Số lượng tồn kho sau khi điều chỉnh không được âm',
        });
      }
    }
    // Đên đây thì kho đã được thay đổi thành công
    // Kiểm tra có phải phát sự kiện không
    const oldStock = updated.stock - dto.delta;
    if (oldStock === 0 && updated.stock > 0) {
      try {
        const product = await this.productRepository
          .createQueryBuilder('product')
          .innerJoin('product.category', 'category')
          .where('product.id = :id', { id })
          .andWhere('product.isActive = :isActive', { isActive: true })
          .andWhere('category.isActive = :isActive', { isActive: true })
          .select('product.name', 'name')
          .getRawOne<{ name: string }>();

        if (product) {
          this.eventEmitter.emit(PRODUCT_RESTOCKED_EVENT, {
            productId: updated.id,
            productName: product.name,
          } satisfies ProductRestockedEvent);
          this.logger.log(`Phát sự kiện hoàn kho thành công #${updated.id}`);
        }
      } catch (error) {
        // chỉ log không ném lỗi
        this.logger.error(
          `Gặp lỗi khi phát sự kiện hoàn cho sản phẩm #${updated.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }

    // Ghi nhớ `BR-017`: tuyệt đối KHÔNG phát `product.restocked` từ các luồng hoàn kho do hủy đơn trong `OrdersService`.
    return { id: updated.id, stock: updated.stock };
  }

  /**
   * Ánh xạ `Product` entity sang DTO phần tử danh sách cho Admin (`T-110`).
   */
  toAdminListItemDto(product: Product, thumbnailKey?: string): AdminProductListItemResponseDto {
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
      thumbnailUrl:
        thumbnailKey !== undefined
          ? thumbnailKey
            ? this.uploadsService.buildPublicUrl(thumbnailKey)
            : null
          : this.pickThumbnailAndCreateUrl(product),
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }

  /**
   * Ánh xạ `Product` entity sang DTO chi tiết cho Admin (`T-110`).
   */
  toAdminDetailDto(product: Product): AdminProductResponseDto {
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
      images: this.mapProductImages(product),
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
        message: 'Giá tối thiểu không được lớn hơn giá tối đa',
        details: [{ field: 'minPrice', message: 'Giá tối thiểu không được lớn hơn giá tối đa' }],
      });
    }

    const qb = this.createActiveProductListQb();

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

    this.applySearchFilter(q, qb);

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
      .addOrderBy('product.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
    const thumbnailMap = await this.fetchPrimaryThumbnailMap(products.map((product) => product.id));

    return {
      data: products.map((product) =>
        this.toPublicListItemDto(product, thumbnailMap.get(product.id)),
      ),
      meta: createPaginationMeta(totalProducts, page, limit),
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
        message: `Không tìm thấy sản phẩm #${id}`,
      });
    }

    let pots: Product[] = [];
    let soils: Product[] = [];

    if (product.productType === ProductType.PLANT) {
      const potsQuery =
        product.size != null
          ? this.createActiveProductListQb()
              .andWhere('product.productType = :productType', {
                productType: ProductType.POT,
              })
              .andWhere('product.size = :size', { size: product.size })
              .andWhere('product.stock > 0')
              .orderBy('product.avgRating', 'DESC')
              .addOrderBy('product.createdAt', 'DESC')
              .addOrderBy('product.id', 'ASC')
              .take(RECOMMENDED_ACCESSORIES_LIMIT)
              .getMany()
          : Promise.resolve<Product[]>([]);

      const soilsQuery =
        product.soilType != null
          ? this.createActiveProductListQb()
              .andWhere('product.productType = :productType', {
                productType: ProductType.SOIL_FERTILIZER,
              })
              .andWhere('product.soilType = :soilType', {
                soilType: product.soilType,
              })
              .andWhere('product.stock > 0')
              .orderBy('product.avgRating', 'DESC')
              .addOrderBy('product.createdAt', 'DESC')
              .addOrderBy('product.id', 'ASC')
              .take(RECOMMENDED_ACCESSORIES_LIMIT)
              .getMany()
          : Promise.resolve<Product[]>([]);

      [pots, soils] = await Promise.all([potsQuery, soilsQuery]);
    }

    const accessoryThumbnails = await this.fetchPrimaryThumbnailMap(
      [...pots, ...soils].map((item) => item.id),
    );

    return this.toPublicDetailDto(product, {
      pots: pots.map((pot) => this.toPublicListItemDto(pot, accessoryThumbnails.get(pot.id))),
      soils: soils.map((soil) => this.toPublicListItemDto(soil, accessoryThumbnails.get(soil.id))),
    });
  }

  /**
   * Ánh xạ `Product` entity sang DTO phần tử danh sách công khai (`T-111`).
   */
  toPublicListItemDto(product: Product, thumbnailKey?: string): PublicProductListItemResponseDto {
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
      thumbnailUrl: thumbnailKey
        ? this.uploadsService.buildPublicUrl(thumbnailKey)
        : this.pickThumbnailAndCreateUrl(product),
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
      images: this.mapProductImages(product),
      recommendedAccessories,
      createdAt: product.createdAt,
    };
  }

  /**
   * Gợi ý tối đa 10 cây cảnh phù hợp với điều kiện không gian sống (`POST /api/v1/products/recommend`, `T-112`, `FR-014`, `BR-001`, `BR-010`, `US-10`).
   * Với cấu hình và quy mô hiện tại, việc đưa toàn bộ Plant từ DB lên RAM vẫn còn ổn, tạo dư địa cải thiện thêm sau này
   */
  async recommendPlants(dto: RecommendPlantsDto): Promise<RecommendedPlantResponseDto[]> {
    // Chỉ load các cây lên, không load ảnh.
    const qb = this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .select(PUBLIC_PRODUCT_LIST_SELECT)
      .addSelect(['product.isActive', 'product.wateringIntervalDays', 'product.toxicityNote'])
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('category.isActive = :categoryActive', { categoryActive: true })
      .andWhere('product.productType = :productType', {
        productType: ProductType.PLANT,
      })
      .andWhere('product.stock > 0');
    if (dto.hasPets === true) {
      qb.andWhere('product.isPetFriendly = true');
    }
    const candidates = await qb.getMany();

    // Gọi PlantMatchScoringService để chấm điểm
    const matchingResults = this.plantMatchScoringService.rankPlants(
      candidates,
      dto,
      RECOMMENDED_PLANTS_LIMIT,
    );

    const matchingPlantsIds = matchingResults.map((result) => result.plant.id);
    const imageMap = await this.fetchPrimaryThumbnailMap(matchingPlantsIds);

    return matchingResults.map((matchingResult) => {
      const plant = matchingResult.plant;

      return {
        ...this.toPublicListItemDto(plant, imageMap.get(plant.id)),
        wateringIntervalDays: plant.wateringIntervalDays,
        matchScore: matchingResult.matchScore,
        reasons: matchingResult.reasons,
        warnings: matchingResult.warnings,
      };
    });
  }

  /**
   * Lấy key ảnh đại diện (`sort_order` nhỏ nhất) cho danh sách `productIds` chỉ trong 1 query `ROW_NUMBER()`.
   */
  async fetchPrimaryThumbnailMap(productIds: readonly string[]): Promise<Map<string, string>> {
    const uniqueIds = Array.from(new Set(productIds));
    if (uniqueIds.length === 0) {
      return new Map();
    }

    const rankedImages = this.productImageRepository
      .createQueryBuilder('pi')
      .select('pi.product_id', 'product_id')
      .addSelect('pi.key', 'key')
      .addSelect(
        `ROW_NUMBER() OVER (
          PARTITION BY pi.product_id
          ORDER BY
            pi.sort_order ASC,
            pi.id ASC
        )`,
        'row_number',
      )
      .where('pi.product_id IN (:...ids)', {
        ids: uniqueIds,
      });

    const productImages = await this.productImageRepository
      .createQueryBuilder()
      .select('ranked.product_id', 'productId')
      .addSelect('ranked.key', 'key')
      .from(`(${rankedImages.getQuery()})`, 'ranked')
      .where('ranked.row_number = 1')
      .setParameters(rankedImages.getParameters())
      .getRawMany<{ productId: string; key: string }>();

    return new Map(productImages.map((image) => [image.productId, image.key]));
  }

  /**
   * Helper hỗ trợ tạo queryBuilder cho sản phẩm isActive
   */
  private createActiveProductQb() {
    return this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .leftJoinAndSelect('product.images', 'image')
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('category.isActive = :categoryActive', { categoryActive: true });
  }

  /**
   * Helper tạo queryBuilder tối giản cho danh sách sản phẩm công khai (chỉ lấy cột cần thiết, không join ảnh).
   */
  private createActiveProductListQb() {
    return this.productRepository
      .createQueryBuilder('product')
      .innerJoin('product.category', 'category')
      .select(PUBLIC_PRODUCT_LIST_SELECT)
      .where('product.isActive = :isActive', { isActive: true })
      .andWhere('category.isActive = :categoryActive', { categoryActive: true });
  }

  /**
   * Helper hỗ trợ thêm Search Filter ILIKE cho findAll
   * @param q query string (tên sản phẩm)
   * @param qb queryBuilder object để gắn vào
   */
  private applySearchFilter(q: string | undefined, qb: SelectQueryBuilder<Product>) {
    if (q !== undefined) {
      const normalizedQuery = normalizeVietnameseText(q);

      if (normalizedQuery) {
        const escapedQuery = escapeIlikePattern(normalizedQuery);

        qb.andWhere(`product.searchText ILIKE :q ESCAPE '\\'`, {
          q: `%${escapedQuery}%`,
        });
      }
    }
  }

  /**
   * Helper hỗ trợ kiểm tra tất cả ảnh trong sản phẩm đều tồn tại
   * @param imageKeys danh sách key của sản phẩm
   */
  private async assertImageKeysExist(imageKeys: string[]) {
    const imageExists = await Promise.all(
      imageKeys.map((key) => this.uploadsService.productImageExists(key)),
    );

    if (imageExists.some((exists) => !exists))
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.INVALID_IMAGE_KEY,
        message: 'Một hoặc nhiều khóa hình ảnh không hợp lệ',
      });
  }

  /**
   * Helper lấy ảnh có sortOrder nhỏ nhất làm thumbnail và tạo public url
   * @param product sản phẩm
   * @returns string public url hoặc null
   */
  private pickThumbnailAndCreateUrl(product: Product): string | null {
    const thumbnailKey = (product.images ?? []).reduce<ProductImage | undefined>(
      (min, img) => (!min || img.sortOrder < min.sortOrder ? img : min),
      undefined,
    )?.key;
    return thumbnailKey === undefined ? null : this.uploadsService.buildPublicUrl(thumbnailKey);
  }

  /**
   * Helper chuyển đổi ảnh thành các public url
   * @param product sản phẩm
   * @returns dto chứa danh sách ảnh
   */
  private mapProductImages(product: Product): ProductImageResponseDto[] {
    return [...(product.images ?? [])]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((image) => ({
        id: image.id,
        key: image.key,
        url: this.uploadsService.buildPublicUrl(image.key),
        sortOrder: image.sortOrder,
      }));
  }
}
