import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { OrderStatus, PaymentMethod, PaymentStatus } from '../../../common/enums/database.enums';
import { AppException } from '../../../common/exceptions/app.exception';
import { Product } from '../../products/entities/product.entity';
import { OrderItem } from '../entities/order-item.entity';
import { Order } from '../entities/order.entity';
import { VNPAY_CANCEL_GRACE_MINUTES } from '../orders.constants';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from '../services/order-state-transition.guard';

/**
 * Cron Job tự động hủy các đơn hàng VNPay `PENDING/UNPAID` quá hạn thanh toán (`T-208`, `FR-023`, `BR-018`, `BR-022` #10).
 *
 * Chạy định kỳ mỗi 5 phút (`* /5 * * * *`), kiểm tra quá `paymentExpiresAt + 5 phút` (`VNPAY_CANCEL_GRACE_MINUTES`).
 */
@Injectable()
export class VnpayOrderExpiryJob {
  private readonly logger = new Logger(VnpayOrderExpiryJob.name);

  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly orderStateTransitionGuard: OrderStateTransitionGuard,
  ) {}

  /**
   * Quét và hủy nguyên tử từng đơn VNPay quá hạn thanh toán (`FR-023`, `BR-022` dòng #10).
   */
  @Cron('*/5 * * * *')
  async handleExpiredOrders(): Promise<void> {
    try {
      const expiredOrders = await this.orderRepository
        .createQueryBuilder('order')
        .leftJoinAndSelect('order.items', 'items')
        .where('order.payment_method = :paymentMethod', { paymentMethod: PaymentMethod.VNPAY })
        .andWhere('order.order_status = :orderStatus', { orderStatus: OrderStatus.PENDING })
        .andWhere('order.payment_status = :paymentStatus', { paymentStatus: PaymentStatus.UNPAID })
        .andWhere(
          `order.payment_expires_at < NOW() - INTERVAL '${VNPAY_CANCEL_GRACE_MINUTES} minutes'`,
        )
        .getMany();

      if (expiredOrders.length === 0) {
        this.logger.debug('[VNPay Expiry] No expired VNPay orders found');
        return;
      }

      let cancelledCount = 0;

      for (const order of expiredOrders) {
        try {
          const cancelled = await this.cancelExpiredOrder(order);
          if (cancelled) {
            cancelledCount += 1;
          }
        } catch (error) {
          this.logger.error(
            `[VNPay Expiry] Failed to cancel expired order ${order.id}`,
            error instanceof Error ? error.stack : String(error),
          );
        }
      }

      this.logger.log(
        `[VNPay Expiry] Cancelled ${cancelledCount}/${expiredOrders.length} expired VNPay orders`,
      );
    } catch (error) {
      this.logger.error(
        '[VNPay Expiry] Failed to scan expired VNPay orders',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  private async cancelExpiredOrder(order: Order): Promise<boolean> {
    const transition = this.orderStateTransitionGuard.resolveTransition({
      paymentMethod: order.paymentMethod,
      currentOrderStatus: order.orderStatus,
      currentPaymentStatus: order.paymentStatus,
      actor: OrderTransitionActor.SYSTEM_CRON,
      action: OrderTransitionAction.EXPIRE_PAYMENT,
      isPaymentExpired: true,
    });

    if (!transition) {
      return false;
    }

    return this.dataSource.transaction(async (manager) => {
      const updateResult = await manager
        .createQueryBuilder()
        .update(Order)
        .set({
          orderStatus: transition.nextOrderStatus,
          paymentStatus: transition.nextPaymentStatus,
          cancelledBy: transition.effects.cancelledBy,
          cancelReason: transition.effects.systemCancelReason,
        })
        .where('"id" = :orderId', { orderId: order.id })
        .andWhere('order_status = :guardOrderStatus', {
          guardOrderStatus: transition.whereGuard.orderStatus,
        })
        .andWhere('payment_status = :guardPaymentStatus', {
          guardPaymentStatus: transition.whereGuard.paymentStatus,
        })
        .andWhere(`payment_expires_at < NOW() - INTERVAL '${VNPAY_CANCEL_GRACE_MINUTES} minutes'`)
        .execute();

      if (updateResult.affected !== 1) {
        return false;
      }

      if (transition.effects.restoreStock) {
        const sortedItems = this.sortItemsByProductId(order.items);
        for (const item of sortedItems) {
          // BR-017: hoàn kho do hủy/hết hạn đơn TUYỆT ĐỐI KHÔNG phát sự kiện product.restocked
          await this.restoreStockProduct(manager, item);
        }
      }

      // (Hook P3 `T-301`) Nếu `transition.effects.refundUsedPoints && order.usedPoints > 0`: hoàn 100% `order.usedPoints` về `users.green_points`.

      return true;
    });
  }

  private sortItemsByProductId(items: OrderItem[] | undefined): OrderItem[] {
    return [...(items ?? [])].sort((a, b) =>
      a.productId < b.productId ? -1 : a.productId > b.productId ? 1 : 0,
    );
  }

  private async restoreStockProduct(manager: EntityManager, item: OrderItem): Promise<void> {
    const result = await manager
      .getRepository(Product)
      .createQueryBuilder()
      .update(Product)
      .set({
        stock: () => '"stock" + :qty',
      })
      .where('id = :id', { id: item.productId })
      .setParameter('qty', item.quantity)
      .execute();

    if (result.affected !== 1) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: `Product ${item.productId} not found`,
      });
    }
  }
}
