import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { CancelOrderDto } from './dto/cancel-order.dto';
import { CreateOrderDto } from './dto/create-order.dto';
import { CustomerOrdersQueryDto } from './dto/customer-orders-query.dto';
import {
  CreateOrderResponseDto,
  OrderDetailResponseDto,
  OrderItemResponseDto,
  OrderListItemResponseDto,
} from './dto/order-response.dto';
import { OrderItem } from './entities/order-item.entity';
import { Order } from './entities/order.entity';
import { OrderPricingService } from './services/order-pricing.service';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from './services/order-state-transition.guard';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { PaymentMethod, ProductSize, ProductType } from '../../common/enums/database.enums';
import { User } from '../users/entities/user.entity';
import { Product } from '../products/entities/product.entity';

interface ClaimedProductRow {
  id: string;
  name: string;
  price: number;
  product_type: ProductType;
  size: ProductSize | null;
}

/**
 * Service quản lý đơn hàng phía khách hàng — luồng COD Phase 1
 * (`T-114`, `FR-016`..`FR-018`, `BR-001`..`BR-007`, `BR-017`, `BR-020`..`BR-022`, `NFR-008`, `ADR-006`, `ADR-007`, `ADR-013`).
 */
@Injectable()
export class OrdersService {
  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly orderPricingService: OrderPricingService,
    private readonly orderStateTransitionGuard: OrderStateTransitionGuard,
  ) {}

  /**
   * Tạo đơn hàng COD mới trong 1 database transaction nguyên tử (`POST /api/v1/orders`, `FR-016`, `NFR-008`).
   */
  async createCustomerOrder(userId: string, dto: CreateOrderDto): Promise<CreateOrderResponseDto> {
    // 1. Kiểm tra phase 1, mặc định fallback về COD
    const paymentMethod = dto.paymentMethod ?? PaymentMethod.COD;
    if (paymentMethod !== PaymentMethod.COD) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Chưa hỗ trợ hình thức thanh toán khác ngoài COD',
      });
    }

    const usedPoints = dto.usedPoints ?? 0;
    if (usedPoints > 0) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Chưa hỗ trợ hình thức giảm giá sử dung green points',
      });
    }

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
    const sortItems = [...dto.items].sort((a, b) =>
      a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
    );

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
          message: 'Unauthorized',
        });
      }

      // Thêm kiểm tra green point đang có và đếm tối đa 2 đơn VNPAY PENDING/UNPAID, phase 2 và phase 3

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

      // 5.d Tính toán tổng tiền
      const orderPricingResult = this.orderPricingService.calculate({
        items: pricingItems,
        usedPoints: 0,
        userGreenPoints: user.greenPoints,
      });

      // 5.e lưu order và order_items
      const order = await orderRepositoryTransaction.save({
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

      await orderItemRepositoryTransaction.save(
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

      const savedOrder = await orderRepositoryTransaction.findOne({
        where: { id: order.id },
        relations: {
          items: true,
        },
      });

      if (!savedOrder) {
        throw new Error('Order not found after creation');
      }

      return { savedOrder };
    });
    return this.toOrderDetailDto(savedOrder);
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
        message: `Order #${orderId} can not be found`,
      });
    }

    // Gắn cờ isReviewd cho phase 2.
    return this.toOrderDetailDto(order);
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
          message: `Order #${orderId} can not be found`,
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
          message: 'Invalid order transition',
        });
      }

      if (transition.effects.restoreStock) {
        const sortItems = [...order.items].sort((a, b) =>
          a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
        );
        for (const item of sortItems) {
          await manager
            .getRepository(Product)
            .createQueryBuilder()
            .update(Product)
            .set({
              stock: () => '"stock" + :qty',
            })
            .where('id = :id', { id: item.productId })
            .setParameter('qty', item.quantity)
            .execute();
        }
        // TUYỆT ĐỐI KHÔNG phát sự kiện `product.restocked` khi hoàn kho do hủy đơn (`BR-017`).
        // (Hook Phase 3 `T-301`: hoàn 100% `order.usedPoints` nếu `transition.effects.refundUsedPoints`).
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
   * Ánh xạ `OrderItem` entity sang `OrderItemResponseDto` bằng whitelist tường minh.
   */
  toOrderItemDto(item: OrderItem): OrderItemResponseDto {
    return {
      id: item.id,
      productId: item.productId,
      productName: item.productName,
      productType: item.productType,
      size: item.size,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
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
  toOrderDetailDto(order: Order): OrderDetailResponseDto {
    return {
      ...this.toOrderListItemDto(order),
      items: (order.items ?? []).map((item) => this.toOrderItemDto(item)),
    };
  }
}
