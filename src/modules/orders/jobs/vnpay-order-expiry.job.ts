import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { OrderStatus, PaymentMethod, PaymentStatus } from '../../../common/enums/database.enums';
import { Order } from '../entities/order.entity';
import { VNPAY_CANCEL_GRACE_MINUTES, VNPAY_EXPIRY_BATCH_SIZE } from '../orders.constants';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from '../services/order-state-transition.guard';
import { restoreOrderItemsStock } from '../utils/order-stock.util';
import { refundOrderUsedPoints } from '../utils/order-points.util';

/**
 * Cron Job tự động hủy các đơn hàng VNPay `PENDING/UNPAID` quá hạn thanh toán (`T-208`, `FR-023`, `BR-018`, `BR-022` #10).
 *
 * Chạy định kỳ mỗi 5 phút (`* /5 * * * *`), kiểm tra quá `paymentExpiresAt + 5 phút` (`VNPAY_CANCEL_GRACE_MINUTES`).
 */
@Injectable()
export class VnpayOrderExpiryJob {
  private readonly logger = new Logger(VnpayOrderExpiryJob.name);
  private isRunning = false;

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
    if (this.isRunning) {
      this.logger.warn('[VNPay Expiry] Previous scan is still running; skipping tick');
      return;
    }

    this.isRunning = true;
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
        .orderBy('order.paymentExpiresAt', 'ASC')
        .take(VNPAY_EXPIRY_BATCH_SIZE)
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
    } finally {
      this.isRunning = false;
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

      if (transition.effects.refundUsedPoints && order.usedPoints > 0) {
        await refundOrderUsedPoints(manager, order.userId, order.usedPoints);
      }

      if (transition.effects.restoreStock) {
        // BR-017: hoàn kho do hủy/hết hạn đơn TUYỆT ĐỐI KHÔNG phát sự kiện product.restocked
        await restoreOrderItemsStock(manager, order.items);
      }

      return true;
    });
  }
}
