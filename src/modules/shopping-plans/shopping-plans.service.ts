import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { ShoppingPlanStatus } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { OrderPricingService } from '../orders/services/order-pricing.service';
import { Product } from '../products/entities/product.entity';
import { User } from '../users/entities/user.entity';
import { CreateShoppingPlanDto, ShoppingPlanItemInputDto } from './dto/create-shopping-plan.dto';
import {
  CheckoutPreviewItemResponseDto,
  CheckoutPreviewResponseDto,
  ShoppingPlanDetailResponseDto,
  ShoppingPlanItemResponseDto,
  ShoppingPlanListItemResponseDto,
} from './dto/shopping-plan-response.dto';
import { CheckoutPreviewQueryDto, ShoppingPlansQueryDto } from './dto/shopping-plans-query.dto';
import { UpdateShoppingPlanDto } from './dto/update-shopping-plan.dto';
import { ShoppingPlanItem } from './entities/shopping-plan-item.entity';
import { ShoppingPlan } from './entities/shopping-plan.entity';
import {
  DEFAULT_FRONTEND_BASE_URL,
  ShoppingPlanItemAvailabilityStatus,
} from './shopping-plans.constants';

/**
 * Service quản lý Kế hoạch mua sắm (`Shopping Plans`) & Xem trước báo giá Handoff
 * (`T-405`, `US-21`, `FR-031`, `BR-032`, `BR-036`, `ADR-018`).
 */
@Injectable()
export class ShoppingPlansService {
  constructor(
    @InjectRepository(ShoppingPlan)
    private readonly shoppingPlanRepository: Repository<ShoppingPlan>,
    @InjectRepository(ShoppingPlanItem)
    private readonly shoppingPlanItemRepository: Repository<ShoppingPlanItem>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly orderPricingService: OrderPricingService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Tạo kế hoạch mua sắm mới ở trạng thái `DRAFT` (`POST /api/v1/shopping-plans`, `FR-031`, `BR-032`).
   */
  async create(userId: string, dto: CreateShoppingPlanDto): Promise<ShoppingPlanDetailResponseDto> {
    this.assertNoDuplicatePlanItems(dto.items);

    return this.dataSource.transaction(async (manager) => {
      const availableProductsMap = await this.fetchAndAssertAvailableProducts(manager, dto.items);

      const plan = manager.create(ShoppingPlan, {
        userId,
        title: dto.title,
        spaceProfile: dto.spaceProfile ?? null,
        budgetVnd: dto.budgetVnd ?? null,
        status: ShoppingPlanStatus.DRAFT,
        convertedOrderId: null,
        notes: dto.notes ?? null,
      });
      const savedPlan = await manager.save(ShoppingPlan, plan);

      const itemEntities = dto.items.map((item) =>
        manager.create(ShoppingPlanItem, {
          planId: savedPlan.id,
          productId: item.productId,
          quantity: item.quantity,
          rationale: item.rationale ?? null,
          warnings: item.warnings ?? [],
        }),
      );
      const savedItems = await manager.save(ShoppingPlanItem, itemEntities);

      return this.toDetailResponseDto(savedPlan, savedItems, availableProductsMap);
    });
  }

  /**
   * Lấy danh sách kế hoạch mua sắm của khách hàng hiện tại có phân trang & lọc trạng thái
   * (`GET /api/v1/shopping-plans`, `FR-031`, `BR-036`).
   */
  async findAllByUser(
    userId: string,
    query: ShoppingPlansQueryDto,
  ): Promise<PaginatedResponseData<ShoppingPlanListItemResponseDto>> {
    const { page, limit, status } = query;

    const qb = this.shoppingPlanRepository
      .createQueryBuilder('plan')
      .where('plan.userId = :userId', { userId });

    if (status !== undefined) {
      qb.andWhere('plan.status = :status', { status });
    }

    const [plans, total] = await qb
      .orderBy('plan.updatedAt', 'DESC')
      .addOrderBy('plan.id', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const itemCountMap = await this.fetchItemCountMap(plans.map((plan) => plan.id));

    return {
      data: plans.map((plan) => ({
        id: plan.id,
        title: plan.title,
        spaceProfile: plan.spaceProfile,
        budgetVnd: plan.budgetVnd,
        status: plan.status,
        convertedOrderId: plan.convertedOrderId,
        notes: plan.notes,
        itemCount: itemCountMap.get(plan.id) ?? 0,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      })),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Xem chi tiết kế hoạch mua sắm của khách hàng hiện tại kèm thông tin sản phẩm live
   * (`GET /api/v1/shopping-plans/:id`, `FR-031`, `BR-036`).
   */
  async findOneByUser(userId: string, planId: string): Promise<ShoppingPlanDetailResponseDto> {
    const plan = await this.loadOwnedPlanWithItems(userId, planId);
    if (!plan) {
      throw this.createPlanNotFoundException();
    }

    return this.toDetailResponseDtoFromLoaded(plan);
  }

  /**
   * Cập nhật kế hoạch mua sắm khi đang ở trạng thái `DRAFT` (`PATCH /api/v1/shopping-plans/:id`,
   * `FR-031`, `BR-032`, `BR-036`).
   */
  async update(
    userId: string,
    planId: string,
    dto: UpdateShoppingPlanDto,
  ): Promise<ShoppingPlanDetailResponseDto> {
    if (dto.items !== undefined) {
      this.assertNoDuplicatePlanItems(dto.items);
    }

    return this.dataSource.transaction(async (manager) => {
      const plan = await this.lockOwnedPlan(manager, userId, planId);
      if (!plan) {
        throw this.createPlanNotFoundException();
      }

      if (plan.status !== ShoppingPlanStatus.DRAFT) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
          message: 'Chỉ có thể chỉnh sửa kế hoạch mua sắm đang ở trạng thái DRAFT',
        });
      }

      if (dto.items !== undefined) {
        await this.fetchAndAssertAvailableProducts(manager, dto.items);
      }

      if (dto.title !== undefined) {
        plan.title = dto.title;
      }
      if (dto.spaceProfile !== undefined) {
        plan.spaceProfile = dto.spaceProfile;
      }
      if (dto.budgetVnd !== undefined) {
        plan.budgetVnd = dto.budgetVnd;
      }
      if (dto.notes !== undefined) {
        plan.notes = dto.notes;
      }
      plan.updatedAt = new Date();

      await manager.save(ShoppingPlan, plan);

      if (dto.items !== undefined) {
        await manager.delete(ShoppingPlanItem, { planId: plan.id });

        const replacementItems = dto.items.map((item) =>
          manager.create(ShoppingPlanItem, {
            planId: plan.id,
            productId: item.productId,
            quantity: item.quantity,
            rationale: item.rationale ?? null,
            warnings: item.warnings ?? [],
          }),
        );
        await manager.save(ShoppingPlanItem, replacementItems);
      }

      const reloadedPlan = await this.loadOwnedPlanWithItems(userId, planId, manager);
      if (!reloadedPlan) {
        throw this.createPlanNotFoundException();
      }

      return this.toDetailResponseDtoFromLoaded(reloadedPlan);
    });
  }

  /**
   * Lưu trữ kế hoạch mua sắm (`DRAFT -> ARCHIVED`, idempotent khi đã `ARCHIVED`, chặn `CONVERTED`)
   * (`PATCH /api/v1/shopping-plans/:id/archive`, `FR-031`, `BR-032`, `BR-036`).
   */
  async archive(userId: string, planId: string): Promise<ShoppingPlanDetailResponseDto> {
    return this.dataSource.transaction(async (manager) => {
      const plan = await this.lockOwnedPlan(manager, userId, planId);
      if (!plan) {
        throw this.createPlanNotFoundException();
      }

      if (plan.status === ShoppingPlanStatus.CONVERTED) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
          message: 'Không thể lưu trữ kế hoạch mua sắm đã được chuyển thành đơn hàng',
        });
      }

      if (plan.status === ShoppingPlanStatus.DRAFT) {
        plan.status = ShoppingPlanStatus.ARCHIVED;
        plan.updatedAt = new Date();
        await manager.save(ShoppingPlan, plan);
      }

      const reloadedPlan = await this.loadOwnedPlanWithItems(userId, planId, manager);
      if (!reloadedPlan) {
        throw this.createPlanNotFoundException();
      }

      return this.toDetailResponseDtoFromLoaded(reloadedPlan);
    });
  }

  /**
   * Xem trước báo giá live & tình trạng tồn kho Handoff — TUYỆT ĐỐI không khóa kho
   * (`GET /api/v1/shopping-plans/:id/checkout-preview`, `FR-031`, `BR-032`, `BR-036`, `ADR-018`).
   */
  async getCheckoutPreview(
    userId: string,
    planId: string,
    query: CheckoutPreviewQueryDto,
  ): Promise<CheckoutPreviewResponseDto> {
    const plan = await this.loadOwnedPlanWithItems(userId, planId);
    if (!plan) {
      throw this.createPlanNotFoundException();
    }

    const usedPoints = query.usedPoints ?? 0;
    let userGreenPoints = 0;

    if (usedPoints > 0) {
      const user = await this.userRepository.findOne({
        where: { id: userId },
        select: { id: true, greenPoints: true },
      });
      if (!user) {
        throw this.createPlanNotFoundException();
      }
      userGreenPoints = user.greenPoints;
    }

    const items = plan.items ?? [];
    const previewItems: CheckoutPreviewItemResponseDto[] = items.map((item) => {
      const availabilityStatus = this.resolveAvailabilityStatus(item);
      return {
        productId: item.productId,
        productName: item.product.name,
        unitPrice: item.product.price,
        quantity: item.quantity,
        availableStock: item.product.stock,
        availabilityStatus,
        rationale: item.rationale,
        warnings: item.warnings ?? [],
      };
    });

    const pricing = this.orderPricingService.calculate({
      items: items.map((item) => ({
        unitPrice: item.product.price,
        quantity: item.quantity,
        productType: item.product.productType,
        size: item.product.size,
      })),
      usedPoints,
      userGreenPoints,
    });

    const canCheckout =
      plan.status === ShoppingPlanStatus.DRAFT &&
      previewItems.length > 0 &&
      previewItems.every(
        (item) => item.availabilityStatus === ShoppingPlanItemAvailabilityStatus.OK,
      );

    const frontendBaseUrl = (
      this.configService.get<string>('FRONTEND_BASE_URL') ?? DEFAULT_FRONTEND_BASE_URL
    ).replace(/\/+$/, '');
    const handoffUrl = `${frontendBaseUrl}/agent/checkout/${plan.id}`;
    const isWithinBudget = plan.budgetVnd !== null ? pricing.totalAmount <= plan.budgetVnd : null;

    return {
      planId: plan.id,
      status: plan.status,
      canCheckout,
      handoffUrl,
      pricing,
      budgetVnd: plan.budgetVnd,
      isWithinBudget,
      items: previewItems,
    };
  }

  /**
   * Kiểm tra trùng lặp `productId` trong danh sách dòng sản phẩm (`BR-032`).
   */
  private assertNoDuplicatePlanItems(items: readonly ShoppingPlanItemInputDto[]): void {
    const seenProductIds = new Set<string>();
    for (const item of items) {
      if (seenProductIds.has(item.productId)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.DUPLICATE_PLAN_ITEM,
          message: 'Không được trùng productId trong cùng một kế hoạch mua sắm',
          details: { productId: item.productId },
        });
      }
      seenProductIds.add(item.productId);
    }
  }

  /**
   * Kiểm tra toàn bộ `productId` đều tồn tại và khả dụng (`product.isActive && category.isActive`, `BR-001`, `BR-032`).
   */
  private async fetchAndAssertAvailableProducts(
    manager: EntityManager,
    items: readonly ShoppingPlanItemInputDto[],
  ): Promise<Map<string, Product>> {
    const productIds = items.map((item) => item.productId);
    const availableProducts = await manager
      .createQueryBuilder(Product, 'product')
      .innerJoinAndSelect('product.category', 'category')
      .where('product.id IN (:...productIds)', { productIds })
      .andWhere('product.isActive = true')
      .andWhere('category.isActive = true')
      .getMany();

    const productMap = new Map(availableProducts.map((product) => [product.id, product]));

    for (const item of items) {
      if (!productMap.has(item.productId)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
          message: 'Sản phẩm hiện không khả dụng',
          details: { productId: item.productId },
        });
      }
    }

    return productMap;
  }

  /**
   * Khóa dòng `shopping_plans` (`SELECT ... FOR UPDATE`) theo `(id, userId)` để chống race condition khi sửa/lưu trữ.
   */
  private lockOwnedPlan(
    manager: EntityManager,
    userId: string,
    planId: string,
  ): Promise<ShoppingPlan | null> {
    return manager
      .createQueryBuilder(ShoppingPlan, 'plan')
      .setLock('pessimistic_write')
      .where('plan.id = :planId', { planId })
      .andWhere('plan.userId = :userId', { userId })
      .getOne();
  }

  /**
   * Đọc chi tiết `shopping_plans` cùng `items -> product -> category` theo `(id, userId)`.
   */
  private loadOwnedPlanWithItems(
    userId: string,
    planId: string,
    manager?: EntityManager,
  ): Promise<ShoppingPlan | null> {
    const repo = manager ? manager.getRepository(ShoppingPlan) : this.shoppingPlanRepository;
    return repo
      .createQueryBuilder('plan')
      .leftJoinAndSelect('plan.items', 'item')
      .leftJoinAndSelect('item.product', 'product')
      .leftJoinAndSelect('product.category', 'category')
      .where('plan.id = :planId', { planId })
      .andWhere('plan.userId = :userId', { userId })
      .orderBy('item.createdAt', 'ASC')
      .addOrderBy('item.id', 'ASC')
      .getOne();
  }

  /**
   * Đếm số dòng sản phẩm cho mỗi `planId` trên trang hiện tại bằng 1 truy vấn `GROUP BY`.
   */
  private async fetchItemCountMap(planIds: readonly string[]): Promise<Map<string, number>> {
    if (planIds.length === 0) {
      return new Map();
    }

    const rows = await this.shoppingPlanItemRepository
      .createQueryBuilder('item')
      .select('item.planId', 'planId')
      .addSelect('COUNT(item.id)', 'itemCount')
      .where('item.planId IN (:...planIds)', { planIds })
      .groupBy('item.planId')
      .getRawMany<{ planId: string; itemCount: string }>();

    return new Map(rows.map((row) => [row.planId, Number(row.itemCount)]));
  }

  private resolveAvailabilityStatus(item: ShoppingPlanItem): ShoppingPlanItemAvailabilityStatus {
    const isAvailable = this.isProductAvailable(item.product);
    if (!isAvailable) {
      return ShoppingPlanItemAvailabilityStatus.NOT_AVAILABLE;
    }
    if (item.product.stock < item.quantity) {
      return ShoppingPlanItemAvailabilityStatus.INSUFFICIENT_STOCK;
    }
    return ShoppingPlanItemAvailabilityStatus.OK;
  }

  private isProductAvailable(product: Product): boolean {
    return Boolean(product.isActive && product.category?.isActive);
  }

  private toDetailResponseDto(
    plan: ShoppingPlan,
    items: readonly ShoppingPlanItem[],
    productMap: ReadonlyMap<string, Product>,
  ): ShoppingPlanDetailResponseDto {
    return {
      id: plan.id,
      title: plan.title,
      spaceProfile: plan.spaceProfile,
      budgetVnd: plan.budgetVnd,
      status: plan.status,
      convertedOrderId: plan.convertedOrderId,
      notes: plan.notes,
      items: items.map((item) => {
        const product = productMap.get(item.productId)!;
        return this.toItemResponseDto(item, product);
      }),
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }

  private toDetailResponseDtoFromLoaded(plan: ShoppingPlan): ShoppingPlanDetailResponseDto {
    return {
      id: plan.id,
      title: plan.title,
      spaceProfile: plan.spaceProfile,
      budgetVnd: plan.budgetVnd,
      status: plan.status,
      convertedOrderId: plan.convertedOrderId,
      notes: plan.notes,
      items: (plan.items ?? []).map((item) => this.toItemResponseDto(item, item.product)),
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
    };
  }

  private toItemResponseDto(item: ShoppingPlanItem, product: Product): ShoppingPlanItemResponseDto {
    return {
      id: item.id,
      productId: item.productId,
      productName: product.name,
      productType: product.productType,
      size: product.size,
      price: product.price,
      stock: product.stock,
      isAvailable: this.isProductAvailable(product),
      quantity: item.quantity,
      rationale: item.rationale,
      warnings: item.warnings ?? [],
    };
  }

  private createPlanNotFoundException(): AppException {
    return new AppException({
      statusCode: HttpStatus.NOT_FOUND,
      errorCode: ERROR_CODES.NOT_FOUND,
      message: 'Không tìm thấy kế hoạch mua sắm',
    });
  }
}
