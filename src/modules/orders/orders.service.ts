import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { AdminOrdersQueryDto } from './dto/admin-orders-query.dto';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { CustomerOrdersQueryDto } from './dto/customer-orders-query.dto';
import {
  CreateOrderResponseDto,
  OrderDetailResponseDto,
  OrderItemResponseDto,
  OrderListItemResponseDto,
} from './dto/order-response.dto';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import { OrderPricingService } from './services/order-pricing.service';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from './services/order-state-transition.guard';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import {
  formatVnpayDateGmt7,
  normalizeVnpayIpAddr,
  signVnpayParams,
} from '../../common/utils/vnpay.util';
import { restoreOrderItemsStock, sortOrderItemsByProductId } from './utils/order-stock.util';
import { awardOrderEarnedPoints, refundOrderUsedPoints } from './utils/order-points.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  ProductSize,
  ProductType,
  ShoppingPlanStatus,
} from '../../common/enums/database.enums';
import { VNPAY_EXPIRE_MINUTES, VNPAY_MAX_PENDING_ORDERS } from './orders.constants';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';
import { Review } from '../reviews/entities/review.entity';
import { ShoppingPlan } from '../shopping-plans/entities/shopping-plan.entity';

interface ClaimedProductRow {
  id: string;
  name: string;
  price: number;
  product_type: ProductType;
  size: ProductSize | null;
}

/**
 * Service quản lý đơn hàng phía khách hàng (COD Phase 1) và quản trị phía Admin
 * (`T-114`, `T-115`, `FR-016`..`FR-019`, `BR-001`..`BR-007`, `BR-017`, `BR-020`..`BR-022`, `NFR-008`, `NFR-013`, `ADR-006`, `ADR-007`, `ADR-013`).
 */
@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    @InjectRepository(Review)
    private readonly reviewRepository: Repository<Review>,
    private readonly dataSource: DataSource,
    private readonly orderPricingService: OrderPricingService,
    private readonly orderStateTransitionGuard: OrderStateTransitionGuard,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Tạo đơn hàng COD/VNPAY mới trong 1 database transaction nguyên tử (`POST /api/v1/orders`, `FR-016`, `BR-018`, `BR-019`, `NFR-008`).
   */
  async createCustomerOrder(
    userId: string,
    dto: CreateOrderDto,
    clientIp = '127.0.0.1',
  ): Promise<CreateOrderResponseDto> {
    // 1. Mặc định fallback về COD; hỗ trợ cả COD và VNPAY (T-206)
    const paymentMethod = dto.paymentMethod ?? PaymentMethod.COD;

    const usedPoints = dto.usedPoints ?? 0;

    // 2. Kiểm tra trùng productId (FR-016, BR-020)
    const productIdSet = new Set<string>();
    for (const product of dto.items) {
      if (productIdSet.has(product.productId)) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.DUPLICATE_ORDER_ITEM,
          message: 'Trùng sản phẩm trong danh sách gửi lên',
        });
      }
      productIdSet.add(product.productId);
    }

    // 3. Xác thực qua state machine để lấy trạng thái tiếp theo
    const transition = this.orderStateTransitionGuard.assertTransition({
      paymentMethod,
      currentOrderStatus: null,
      currentPaymentStatus: null,
      actor: OrderTransitionActor.CUSTOMER,
      action: OrderTransitionAction.CREATE,
    });

    // 4. Bản sao items để sắp xếp theo productId tăng dần để tránh deadlock
    const sortItems = sortOrderItemsByProductId(dto.items);

    // 5. Thực thi logic chính trong một transaction
    const { savedOrder } = await this.dataSource.transaction(async (manager) => {
      const userRepositoryTransction = manager.getRepository(User);
      const orderRepositoryTransaction = manager.getRepository(Order);
      const orderItemRepositoryTransaction = manager.getRepository(OrderItem);
      // 5.a Khóa dòng users để cập nhật points
      const user = await userRepositoryTransction.findOne({
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!user) {
        throw new AppException({
          statusCode: HttpStatus.UNAUTHORIZED,
          errorCode: ERROR_CODES.UNAUTHORIZED,
          message: 'Chưa xác thực người dùng',
        });
      }

      // 5.a.1 Khóa dòng shopping_plans (nếu gửi shoppingPlanId) đúng thứ tự users -> shopping_plans -> products (`FR-032`, `BR-032`, `BR-036`, `ADR-018`, `ADR-019`)
      if (dto.shoppingPlanId !== undefined) {
        const shoppingPlanRepositoryTransaction = manager.getRepository(ShoppingPlan);
        const shoppingPlan = await shoppingPlanRepositoryTransaction.findOne({
          where: { id: dto.shoppingPlanId, userId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!shoppingPlan) {
          throw new AppException({
            statusCode: HttpStatus.NOT_FOUND,
            errorCode: ERROR_CODES.NOT_FOUND,
            message: `Không tìm thấy kế hoạch mua sắm #${dto.shoppingPlanId}`,
          });
        }

        if (shoppingPlan.status !== ShoppingPlanStatus.DRAFT) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
            message: 'Chỉ có thể tạo đơn hàng từ kế hoạch mua sắm ở trạng thái DRAFT',
          });
        }
      }

      if (paymentMethod === PaymentMethod.VNPAY) {
        const pendingVnpayCount = await orderRepositoryTransaction.count({
          where: {
            userId,
            paymentMethod: PaymentMethod.VNPAY,
            orderStatus: OrderStatus.PENDING,
            paymentStatus: PaymentStatus.UNPAID,
          },
        });

        if (pendingVnpayCount >= VNPAY_MAX_PENDING_ORDERS) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: ERROR_CODES.TOO_MANY_PENDING_PAYMENTS,
            message: 'Vượt quá số lượng đơn VNPay chờ thanh toán tối đa',
          });
        }
      }
      const pricingItems = [];
      // 5.b Trừ kh nguyên tử theo producId ASC
      for (const item of sortItems) {
        const [claimedRows, affected] = await manager.query<[ClaimedProductRow[], number]>(
          `
        UPDATE products 
        SET stock = stock - $1
        WHERE id = $2
          AND stock >= $1
          AND is_active = true
          AND EXISTS (
            SELECT 1
            FROM categories c
            WHERE c.id = products.category_id 
              AND c.is_active = true
          )
        RETURNING id, name, price, product_type, size
        `,
          [item.quantity, item.productId],
        );

        const row = claimedRows[0];

        // 5.c kiểm tra là thiếu kho hay không tồn tại product
        if (affected !== 1 || !row) {
          const product = await manager
            .getRepository(Product)
            .createQueryBuilder('product')
            .leftJoinAndSelect('product.category', 'category')
            .where('product.id = :id', { id: item.productId })
            .getOne();

          if (!product || !product.isActive || !product.category?.isActive) {
            throw new AppException({
              statusCode: HttpStatus.BAD_REQUEST,
              errorCode: ERROR_CODES.PRODUCT_NOT_AVAILABLE,
              message: `Sản phẩm #${item.productId} không khả dụng`,
              details: { productId: item.productId },
            });
          }

          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
            message: `Sản phẩm #${item.productId} không đủ tồn kho`,
            details: { productId: item.productId },
          });
        }

        pricingItems.push({
          unitPrice: row.price,
          quantity: item.quantity,
          productType: row.product_type,
          size: row.size,
          id: row.id,
          name: row.name,
        });
      }

      // 5.d Tính toán tổng tiền (validate POINTS_EXCEED_LIMIT & POINTS_NOT_ENOUGH theo BR-004)
      const orderPricingResult = this.orderPricingService.calculate({
        items: pricingItems,
        usedPoints,
        userGreenPoints: user.greenPoints,
      });

      if (usedPoints > 0) {
        await this.deductUserGreenPoints(manager, userId, usedPoints);
      }

      // 5.e lưu order và order_items
      const order: Order = await orderRepositoryTransaction.save({
        userId: userId,
        receiverName: dto.receiverName,
        phone: dto.phone,
        address: dto.address,
        paymentMethod: paymentMethod,
        orderStatus: transition.nextOrderStatus,
        paymentStatus: transition.nextPaymentStatus,
        subtotal: orderPricingResult.subtotal,
        shippingFee: orderPricingResult.shippingFee,
        usedPoints: usedPoints,
        discountAmount: orderPricingResult.discountAmount,
        earnedPoints: orderPricingResult.earnedPoints,
        totalAmount: orderPricingResult.totalAmount,
        isPointsAwarded: false,
        cancelReason: null,
        cancelledBy: null,
        vnpTxnRef: null,
        vnpTransactionNo: null,
        vnpPayDate: null,
        paymentExpiresAt: null,
      });

      const saveOrderItems = await orderItemRepositoryTransaction.save(
        pricingItems.map((item) => ({
          orderId: order.id,
          productId: item.id,
          productName: item.name,
          productType: item.productType,
          size: item.size,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
      );

      if (paymentMethod === PaymentMethod.VNPAY) {
        const vnpTxnRef = order.id.replace(/-/g, '');
        const paymentExpiresAt = new Date(
          order.createdAt.getTime() + VNPAY_EXPIRE_MINUTES * 60 * 1000,
        );
        await orderRepositoryTransaction.update(order.id, {
          vnpTxnRef,
          paymentExpiresAt,
        });
        order.vnpTxnRef = vnpTxnRef;
        order.paymentExpiresAt = paymentExpiresAt;
      }

      // 5.f Chuyển trạng thái shopping_plans DRAFT -> CONVERTED nguyên tử trong cùng transaction (`FR-032`, `BR-032`, `ADR-018`)
      if (dto.shoppingPlanId !== undefined) {
        const planUpdateResult = await manager
          .getRepository(ShoppingPlan)
          .createQueryBuilder()
          .update(ShoppingPlan)
          .set({
            status: ShoppingPlanStatus.CONVERTED,
            convertedOrderId: order.id,
          })
          .where('id = :planId', { planId: dto.shoppingPlanId })
          .andWhere('user_id = :userId', { userId })
          .andWhere('status = :draftStatus', { draftStatus: ShoppingPlanStatus.DRAFT })
          .execute();

        if (planUpdateResult.affected !== 1) {
          throw new AppException({
            statusCode: HttpStatus.CONFLICT,
            errorCode: ERROR_CODES.SHOPPING_PLAN_NOT_DRAFT,
            message: 'Chỉ có thể tạo đơn hàng từ kế hoạch mua sắm ở trạng thái DRAFT',
          });
        }
      }

      return { savedOrder: { ...order, items: saveOrderItems } };
    });

    const detailDto = this.toOrderDetailDto(savedOrder);
    if (paymentMethod === PaymentMethod.VNPAY) {
      return {
        ...detailDto,
        paymentUrl: this.buildVnpayPaymentUrl(savedOrder, clientIp),
      };
    }

    return detailDto;
  }

  /**
   * Danh sách đơn hàng cá nhân của khách hàng có phân trang (`GET /api/v1/orders`, `FR-017`, `NFR-004`).
   */
  async findAllByCustomer(
    userId: string,
    query: CustomerOrdersQueryDto,
  ): Promise<PaginatedResponseData<OrderListItemResponseDto>> {
    const { orderStatus, page, limit } = query;

    const qb = this.orderRepository
      .createQueryBuilder('order')
      .where('order.userId = :userId', { userId });

    if (orderStatus) {
      qb.andWhere('order.orderStatus = :orderStatus', { orderStatus });
    }

    const [orders, total] = await qb
      .orderBy('order.createdAt', 'DESC')
      .addOrderBy('order.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: orders.map((order) => this.toOrderListItemDto(order)),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Xem chi tiết một đơn hàng cá nhân (`GET /api/v1/orders/:id`, `FR-017`, `NFR-004`, `ADR-013`).
   * Chỉ endpoint này trả về `isReviewed:boolean`
   */
  async findOneByCustomer(userId: string, orderId: string): Promise<OrderDetailResponseDto> {
    const order = await this.orderRepository.findOne({
      where: {
        id: orderId,
        userId: userId,
      },
      relations: { items: true },
    });

    if (!order) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Không tìm thấy đơn hàng #${orderId}`,
      });
    }

    let reviewedOrderItemIds: Set<string>;
    const orderItems = order.items ?? [];
    if (order.orderStatus === OrderStatus.DELIVERED && orderItems.length > 0) {
      const reviews = await this.reviewRepository.find({
        where: { orderItemId: In(orderItems.map((item) => item.id)) },
        select: { orderItemId: true },
      });

      reviewedOrderItemIds = new Set<string>(reviews.map((review) => review.orderItemId));
    } else {
      reviewedOrderItemIds = new Set<string>();
    }

    return this.toOrderDetailDto(order, reviewedOrderItemIds);
  }

  /**
   * Khách hàng hủy đơn chưa xác nhận (`PATCH /api/v1/orders/:id/cancel`, `FR-018`, `BR-017`, `BR-021`, `BR-022`).
   */
  async cancelByCustomer(
    userId: string,
    orderId: string,
    dto: CancelOrderDto,
  ): Promise<OrderDetailResponseDto> {
    const cancelReason = dto.cancelReason?.trim() ? dto.cancelReason.trim() : null;

    const { updatedOrder } = await this.dataSource.transaction(async (manager) => {
      const order = await manager.getRepository(Order).findOne({
        where: {
          id: orderId,
          userId: userId,
        },
        relations: { items: true },
      });

      if (!order) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không tìm thấy đơn hàng #${orderId}`,
        });
      }

      const transition = this.orderStateTransitionGuard.assertTransition({
        paymentMethod: order.paymentMethod,
        currentOrderStatus: order.orderStatus,
        currentPaymentStatus: order.paymentStatus,
        actor: OrderTransitionActor.CUSTOMER,
        action: OrderTransitionAction.CANCEL,
      });

      const updateResult = await manager
        .getRepository(Order)
        .createQueryBuilder()
        .update(Order)
        .set({
          orderStatus: transition.nextOrderStatus,
          paymentStatus: transition.nextPaymentStatus,
          cancelledBy: transition.effects.cancelledBy,
          cancelReason,
        })
        .where('id = :orderId', { orderId })
        .andWhere('user_id = :userId', { userId })
        .andWhere('order_status = :guardOrderStatus', {
          guardOrderStatus: transition.whereGuard.orderStatus,
        })
        .andWhere('payment_status = :guardPaymentStatus', {
          guardPaymentStatus: transition.whereGuard.paymentStatus,
        })
        .returning('id, order_status, payment_status')
        .execute();

      if (updateResult.affected !== 1) {
        // Race condition với admin hoặc IPN, CRON
        // Không hoàn kho và hoàn điểm (`BR-022`, `NFR-013`, `ADR-007`).
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.INVALID_ORDER_TRANSITION,
          message: 'Không thể chuyển đổi trạng thái đơn hàng',
        });
      }

      if (transition.effects.refundUsedPoints && order.usedPoints > 0) {
        await refundOrderUsedPoints(manager, order.userId, order.usedPoints);
      }

      if (transition.effects.restoreStock) {
        // TUYỆT ĐỐI KHÔNG phát sự kiện `product.restocked` khi hoàn kho do hủy đơn (`BR-017`).
        await restoreOrderItemsStock(manager, order.items);
      }

      const updatedOrder = await manager.getRepository(Order).findOne({
        where: { id: order.id },
        relations: {
          items: true,
        },
      });

      if (!updatedOrder) {
        throw new Error('Order not found after update');
      }

      return { updatedOrder };
    });

    return this.toOrderDetailDto(updatedOrder);
  }

  /**
   * Danh sách toàn bộ đơn hàng cho Admin có lọc & phân trang (`GET /api/v1/admin/orders`, `T-115`, `FR-019`).
   */
  async findAllAdmin(
    query: AdminOrdersQueryDto,
  ): Promise<PaginatedResponseData<OrderListItemResponseDto>> {
    const { orderStatus, paymentStatus, paymentMethod, page, limit } = query;
    const qb = this.orderRepository.createQueryBuilder('order');
    if (orderStatus) {
      qb.andWhere('order.orderStatus = :orderStatus', { orderStatus });
    }

    if (paymentStatus) {
      qb.andWhere('order.paymentStatus = :paymentStatus', { paymentStatus });
    }

    if (paymentMethod) {
      qb.andWhere('order.paymentMethod = :paymentMethod', { paymentMethod });
    }

    const [orders, total] = await qb
      .orderBy('order.createdAt', 'DESC')
      .addOrderBy('order.id', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: orders.map((order) => this.toOrderListItemDto(order)),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Xem chi tiết đơn hàng bất kỳ cho Admin (`GET /api/v1/admin/orders/:id`, `T-115`, `FR-019`).
   */
  async findOneAdmin(orderId: string): Promise<OrderDetailResponseDto> {
    const order = await this.orderRepository.findOne({
      where: { id: orderId },
      relations: { items: true },
    });

    if (!order) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Không tìm thấy đơn hàng #${orderId}`,
      });
    }

    return this.toOrderDetailDto(order);
  }

  /**
   * Admin cập nhật trạng thái đơn hàng theo bảng State Machine `BR-022` (`PATCH /api/v1/admin/orders/:id/status`,
   * `T-115`, `FR-019`, `BR-017`, `BR-020`..`BR-022`, `NFR-013`, `ADR-007`).
   */
  async updateStatusByAdmin(
    orderId: string,
    dto: UpdateOrderStatusDto,
  ): Promise<OrderDetailResponseDto> {
    // `PATCH /api/v1/admin/orders/:id/confirm-refund` thuộc Phase 2 (`T-206`); không hỗ trợ đổi/trả hàng sau `DELIVERED`.
    const adminTargetToAction = this.orderStateTransitionGuard.mapAdminTargetStatusToAction(
      dto.status,
    );

    if (adminTargetToAction === null) {
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.INVALID_ORDER_TRANSITION,
        message: 'Không thể chuyển đổi trạng thái đơn hàng',
      });
    }

    const updatedOrder = await this.dataSource.transaction(async (manager) => {
      const orderRepositoryTransaction = manager.getRepository(Order);

      const order = await orderRepositoryTransaction.findOne({
        where: { id: orderId },
        relations: { items: true },
      });

      if (!order) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không tìm thấy đơn hàng #${orderId}`,
        });
      }

      // Kiểm tra transition tiếp theo
      const transition = this.orderStateTransitionGuard.assertTransition({
        paymentMethod: order.paymentMethod,
        currentOrderStatus: order.orderStatus,
        currentPaymentStatus: order.paymentStatus,
        actor: OrderTransitionActor.ADMIN,
        action: adminTargetToAction,
        isPointsAwarded: order.isPointsAwarded,
      });

      const cancelReason = dto.cancelReason?.trim() || null;

      if (transition.effects.requiresCancelReason && !cancelReason) {
        throw new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Vui lòng cung cấp lý do hủy đơn hàng',
        });
      }

      const updatePayload: Partial<Order> = {
        paymentStatus: transition.nextPaymentStatus,
        orderStatus: transition.nextOrderStatus,
        ...(transition.effects.cancelledBy !== null && {
          cancelledBy: transition.effects.cancelledBy,
          cancelReason,
        }),
        ...(transition.effects.awardEarnedPoints && { isPointsAwarded: true }),
      };

      // Atomic update
      const qb = manager
        .createQueryBuilder()
        .update(Order)
        .set(updatePayload)
        .where('"id" = :orderId', { orderId })
        .andWhere('order_status = :guardOrderStatus', {
          guardOrderStatus: transition.whereGuard.orderStatus,
        })
        .andWhere('payment_status = :guardPaymentStatus', {
          guardPaymentStatus: transition.whereGuard.paymentStatus,
        });

      if (transition.whereGuard.requirePointsNotAwarded === true) {
        qb.andWhere('is_points_awarded = false');
      }

      const updateResult = await qb.returning('id, order_status, payment_status').execute();

      if (updateResult.affected !== 1) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.INVALID_ORDER_TRANSITION,
          message: 'Không thể chuyển đổi trạng thái đơn hàng',
        });
      }

      if (transition.effects.refundUsedPoints && order.usedPoints > 0) {
        await refundOrderUsedPoints(manager, order.userId, order.usedPoints);
      }

      if (transition.effects.restoreStock) {
        // Không phát sự kiện product.restocked.
        await restoreOrderItemsStock(manager, order.items);
      }

      if (transition.effects.awardEarnedPoints && order.earnedPoints > 0) {
        await awardOrderEarnedPoints(manager, order.userId, order.earnedPoints);
      }
      const updatedOrder = await orderRepositoryTransaction.findOne({
        where: { id: orderId },
        relations: { items: true },
      });

      if (!updatedOrder) throw new Error('Can not find order after update');

      return updatedOrder;
    });

    return this.toOrderDetailDto(updatedOrder);
  }

  /**
   * Admin xác nhận đã hoàn tiền thủ công cho đơn VNPAY (`PATCH /api/v1/admin/orders/:id/confirm-refund`,
   * `T-206`, `FR-020`, `BR-022` dòng #17).
   */
  async confirmRefundByAdmin(orderId: string): Promise<OrderDetailResponseDto> {
    const updatedOrder = await this.dataSource.transaction(async (manager) => {
      const orderRepositoryTransaction = manager.getRepository(Order);

      const order = await orderRepositoryTransaction.findOne({
        where: { id: orderId },
        relations: { items: true },
      });

      if (!order) {
        throw new AppException({
          statusCode: HttpStatus.NOT_FOUND,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: `Không tìm thấy đơn hàng #${orderId}`,
        });
      }

      const transition = this.orderStateTransitionGuard.assertTransition({
        paymentMethod: order.paymentMethod,
        currentOrderStatus: order.orderStatus,
        currentPaymentStatus: order.paymentStatus,
        actor: OrderTransitionActor.ADMIN,
        action: OrderTransitionAction.CONFIRM_REFUND,
      });

      const updateResult = await manager
        .createQueryBuilder()
        .update(Order)
        .set({
          orderStatus: transition.nextOrderStatus,
          paymentStatus: transition.nextPaymentStatus,
        })
        .where('"id" = :orderId', { orderId })
        .andWhere('order_status = :guardOrderStatus', {
          guardOrderStatus: transition.whereGuard.orderStatus,
        })
        .andWhere('payment_status = :guardPaymentStatus', {
          guardPaymentStatus: transition.whereGuard.paymentStatus,
        })
        .returning('id, order_status, payment_status')
        .execute();

      if (updateResult.affected !== 1) {
        throw new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.INVALID_ORDER_TRANSITION,
          message: 'Không thể chuyển đổi trạng thái đơn hàng',
        });
      }

      const refreshedOrder = await orderRepositoryTransaction.findOne({
        where: { id: orderId },
        relations: { items: true },
      });

      if (!refreshedOrder) {
        throw new Error('Can not find order after update');
      }

      return refreshedOrder;
    });

    return this.toOrderDetailDto(updatedOrder);
  }

  /**
   * Ánh xạ `OrderItem` entity sang `OrderItemResponseDto` bằng whitelist tường minh.
   * chỉ `GET /api/v1/orders/:id` trả về `isReviewed: boolean` (`FR-017`).
   */
  toOrderItemDto(
    item: OrderItem,
    reviewedOrderItemIds?: ReadonlySet<string>,
  ): OrderItemResponseDto {
    return {
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productType: item.productType,
      size: item.size,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      ...(reviewedOrderItemIds !== undefined
        ? { isReviewed: reviewedOrderItemIds.has(item.id) }
        : {}),
    };
  }

  /**
   * Ánh xạ `Order` entity sang `OrderListItemResponseDto` bằng whitelist tường minh.
   */
  toOrderListItemDto(order: Order): OrderListItemResponseDto {
    return {
      id: order.id,
      userId: order.userId,
      receiverName: order.receiverName,
      phone: order.phone,
      address: order.address,
      paymentMethod: order.paymentMethod,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      subtotal: order.subtotal,
      shippingFee: order.shippingFee,
      usedPoints: order.usedPoints,
      discountAmount: order.discountAmount,
      earnedPoints: order.earnedPoints,
      totalAmount: order.totalAmount,
      cancelReason: order.cancelReason,
      cancelledBy: order.cancelledBy,
      paymentExpiresAt: order.paymentExpiresAt,
      createdAt: order.createdAt,
      updatedAt: order.updatedAt,
    };
  }

  /**
   * Ánh xạ `Order` entity kèm `items` sang `OrderDetailResponseDto` bằng whitelist tường minh.
   */
  toOrderDetailDto(
    order: Order,
    reviewedOrderItemIds?: ReadonlySet<string>,
  ): OrderDetailResponseDto {
    return {
      ...this.toOrderListItemDto(order),
      items: (order.items ?? []).map((item) => this.toOrderItemDto(item, reviewedOrderItemIds)),
    };
  }

  /**
   * Xây dựng URL thanh toán VNPay ký HMAC-SHA512 cho đơn hàng (`T-206`, `FR-016`, `BR-018`, `ADR-005`).
   */
  private buildVnpayPaymentUrl(order: Order, clientIp: string): string {
    if (!order.vnpTxnRef || !order.paymentExpiresAt) {
      throw new Error('VNPAY order missing vnpTxnRef or paymentExpiresAt');
    }

    const tmnCode = this.configService.getOrThrow<string>('VNP_TMN_CODE');
    const hashSecret = this.configService.getOrThrow<string>('VNP_HASH_SECRET');
    const vnpUrl = this.configService.getOrThrow<string>('VNP_URL');
    const returnUrl = this.configService.getOrThrow<string>('VNP_RETURN_URL');

    const vnpParams: Record<string, string> = {
      vnp_Version: '2.1.0',
      vnp_Command: 'pay',
      vnp_TmnCode: tmnCode,
      vnp_Amount: String(order.totalAmount * 100),
      vnp_CurrCode: 'VND',
      vnp_TxnRef: order.vnpTxnRef,
      vnp_OrderInfo: `Thanh toan don hang ${order.id}`,
      vnp_OrderType: 'other',
      vnp_Locale: 'vn',
      vnp_ReturnUrl: returnUrl,
      vnp_IpAddr: normalizeVnpayIpAddr(clientIp),
      vnp_CreateDate: formatVnpayDateGmt7(order.createdAt),
      vnp_ExpireDate: formatVnpayDateGmt7(order.paymentExpiresAt),
    };

    const { queryString, secureHash } = signVnpayParams(vnpParams, hashSecret);
    return `${vnpUrl}?${queryString}&vnp_SecureHash=${secureHash}`;
  }

  /**
   * Trừ `usedPoints` của user nguyên tử trong transaction tạo đơn (`T-301`, `FR-016`, `BR-004`, `NFR-008`).
   */
  private async deductUserGreenPoints(
    manager: EntityManager,
    userId: string,
    usedPoints: number,
  ): Promise<void> {
    if (usedPoints <= 0) {
      return;
    }

    const result = await manager
      .getRepository(User)
      .createQueryBuilder()
      .update(User)
      .set({
        greenPoints: () => '"green_points" - :usedPoints',
      })
      .where('id = :userId', { userId })
      .andWhere('green_points >= :usedPoints', { usedPoints })
      .execute();

    if (result.affected !== 1) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.POINTS_NOT_ENOUGH,
        message: 'Số điểm tích lũy hiện tại không đủ',
      });
    }
  }
}
