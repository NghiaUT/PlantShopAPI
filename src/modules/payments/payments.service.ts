import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { timingSafeEqual } from 'node:crypto';
import { DataSource, Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import { hmacSha512Hex } from '../../common/utils/crypto.util';
import { OrderItem } from '../orders/entities/order-item.entity';
import { Order } from '../orders/entities/order.entity';
import {
  OrderStateTransitionGuard,
  OrderTransitionAction,
  OrderTransitionActor,
} from '../orders/services/order-state-transition.guard';
import { restoreOrderItemsStock } from '../orders/utils/order-stock.util';
import { refundOrderUsedPoints } from '../orders/utils/order-points.util';
import { VnpayIpnResponseDto, VnpayReturnResponseDto } from './dto/vnpay-response.dto';
import { VNPAY_IPN_RESPONSES, VNPAY_SUCCESS_CODE } from './payments.constants';

export type VnpayRawQuery = Record<string, string | string[] | undefined>;

/**
 * Service xử lý đối soát thanh toán VNPay IPN & Return URL (`T-207`, `FR-021`, `FR-022`, `BR-023`, `BR-024`).
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Order)
    private readonly orderRepository: Repository<Order>,
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly orderStateTransitionGuard: OrderStateTransitionGuard,
  ) {}

  /**
   * Xử lý VNPay IPN Webhook theo đúng thứ tự ưu tiên 6 bước `BR-023` (`FR-021`, `BR-022` #8/#9/#16).
   * Luôn trả `{ RspCode, Message }` để Controller trả HTTP `200` JSON thô.
   */
  async handleVnpayIpn(rawQuery: VnpayRawQuery): Promise<VnpayIpnResponseDto> {
    try {
      // 1. Verify chữ ký HMAC-SHA512 (RspCode '97')
      if (!this.verifyVnpaySignature(rawQuery)) {
        return { ...VNPAY_IPN_RESPONSES.INVALID_CHECKSUM };
      }

      // 2. Lấy vnp_TxnRef (RspCode '01' nếu thiếu)
      const vnpTxnRef = this.getStringParam(rawQuery, 'vnp_TxnRef');
      if (!vnpTxnRef) {
        return { ...VNPAY_IPN_RESPONSES.ORDER_NOT_FOUND };
      }

      const vnpAmountRaw = this.getStringParam(rawQuery, 'vnp_Amount');
      const vnpResponseCode = this.getStringParam(rawQuery, 'vnp_ResponseCode');
      const vnpTransactionStatus = this.getStringParam(rawQuery, 'vnp_TransactionStatus');
      const isSuccess =
        vnpResponseCode === VNPAY_SUCCESS_CODE && vnpTransactionStatus === VNPAY_SUCCESS_CODE;
      const action = isSuccess
        ? OrderTransitionAction.IPN_PAYMENT_SUCCESS
        : OrderTransitionAction.IPN_PAYMENT_FAILED;

      const vnpTransactionNo = this.getStringParam(rawQuery, 'vnp_TransactionNo') ?? null;
      const vnpPayDate = this.getStringParam(rawQuery, 'vnp_PayDate') ?? null;

      // 3-6. Khóa dòng orders bằng FOR UPDATE trong transaction trước khi resolveTransition
      // (không join relations ở đây vì PostgreSQL không cho FOR UPDATE trên outer join).
      return await this.dataSource.transaction(async (manager) => {
        const order = await manager.getRepository(Order).findOne({
          where: { vnpTxnRef },
          lock: { mode: 'pessimistic_write' },
        });

        if (!order) {
          return { ...VNPAY_IPN_RESPONSES.ORDER_NOT_FOUND };
        }

        // 3. Kiểm tra vnp_Amount === String(order.totalAmount * 100) (RspCode '04')
        if (!vnpAmountRaw || !/^\d+$/.test(vnpAmountRaw)) {
          return { ...VNPAY_IPN_RESPONSES.INVALID_AMOUNT };
        }

        const expectedAmount = String(order.totalAmount * 100);
        if (vnpAmountRaw !== expectedAmount) {
          return { ...VNPAY_IPN_RESPONSES.INVALID_AMOUNT };
        }

        // 5. Tra cứu State Machine cho SYSTEM_IPN (#8, #9, #16); không khớp -> '02'
        const transition = this.orderStateTransitionGuard.resolveTransition({
          paymentMethod: order.paymentMethod,
          currentOrderStatus: order.orderStatus,
          currentPaymentStatus: order.paymentStatus,
          actor: OrderTransitionActor.SYSTEM_IPN,
          action,
        });

        if (!transition) {
          return { ...VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED };
        }

        // 6. Thực thi atomic UPDATE trong transaction; chỉ chạy side effects khi affected === 1
        const updatePayload: Partial<Order> = {
          orderStatus: transition.nextOrderStatus,
          paymentStatus: transition.nextPaymentStatus,
          ...(transition.effects.saveVnpayTransaction && {
            vnpTransactionNo,
            vnpPayDate,
          }),
          ...(transition.effects.cancelledBy !== null && {
            cancelledBy: transition.effects.cancelledBy,
            cancelReason: transition.effects.systemCancelReason,
          }),
        };

        const updateResult = await manager
          .createQueryBuilder()
          .update(Order)
          .set(updatePayload)
          .where('"id" = :orderId', { orderId: order.id })
          .andWhere('order_status = :guardOrderStatus', {
            guardOrderStatus: transition.whereGuard.orderStatus,
          })
          .andWhere('payment_status = :guardPaymentStatus', {
            guardPaymentStatus: transition.whereGuard.paymentStatus,
          })
          .returning('id, order_status, payment_status')
          .execute();

        if (updateResult.affected !== 1) {
          return { ...VNPAY_IPN_RESPONSES.ORDER_ALREADY_CONFIRMED };
        }

        if (transition.effects.refundUsedPoints && order.usedPoints > 0) {
          await refundOrderUsedPoints(manager, order.userId, order.usedPoints);
        }

        if (transition.effects.restoreStock) {
          const orderItems = await manager.getRepository(OrderItem).find({
            where: { orderId: order.id },
          });
          // BR-017: hoàn kho do hủy/thất bại đơn TUYỆT ĐỐI KHÔNG phát sự kiện product.restocked
          await restoreOrderItemsStock(manager, orderItems);
        }

        if (transition.effects.logLateIpnError) {
          this.logger.error(
            `Late VNPay IPN success for cancelled order ${order.id} (vnpTxnRef=${order.vnpTxnRef}, vnpTransactionNo=${vnpTransactionNo ?? 'N/A'}): transitioned to REFUND_PENDING for manual refund`,
          );
        }

        return { ...VNPAY_IPN_RESPONSES.CONFIRM_SUCCESS };
      });
    } catch (error) {
      this.logger.error(
        'Unexpected error while processing VNPay IPN',
        error instanceof Error ? error.stack : String(error),
      );
      return { ...VNPAY_IPN_RESPONSES.UNKNOWN_ERROR };
    }
  }

  /**
   * Xử lý VNPay Return URL (`FR-022`, `BR-024`):
   * CHỈ verify chữ ký HMAC-SHA512 và đọc trạng thái đơn hàng; TUYỆT ĐỐI không cập nhật DB.
   */
  async handleVnpayReturn(rawQuery: VnpayRawQuery): Promise<VnpayReturnResponseDto> {
    if (!this.verifyVnpaySignature(rawQuery)) {
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Chữ ký VNPay không hợp lệ',
        details: [{ field: 'vnp_SecureHash', message: 'Chữ ký không hợp lệ' }],
      });
    }

    const vnpTxnRef = this.getStringParam(rawQuery, 'vnp_TxnRef');
    if (!vnpTxnRef) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy đơn hàng',
      });
    }

    const order = await this.orderRepository.findOne({ where: { vnpTxnRef } });
    if (!order) {
      throw new AppException({
        statusCode: HttpStatus.NOT_FOUND,
        errorCode: ERROR_CODES.NOT_FOUND,
        message: 'Không tìm thấy đơn hàng',
      });
    }

    return {
      orderId: order.id,
      vnpResponseCode: this.getStringParam(rawQuery, 'vnp_ResponseCode') ?? '',
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
    };
  }

  /**
   * Kiểm tra chữ ký HMAC-SHA512 từ query parameters của VNPay (`BR-023`, `BR-024`).
   */
  verifyVnpaySignature(rawQuery: VnpayRawQuery): boolean {
    if (!rawQuery || typeof rawQuery !== 'object') {
      return false;
    }

    const hashSecret = this.configService.getOrThrow<string>('VNP_HASH_SECRET');
    const rawSecureHash = rawQuery.vnp_SecureHash;

    if (typeof rawSecureHash !== 'string' || rawSecureHash.trim().length === 0) {
      return false;
    }

    const receivedHash = rawSecureHash.trim().toLowerCase();
    const sortedParams = new URLSearchParams();
    const sortedKeys = Object.keys(rawQuery)
      .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
      .sort();

    for (const key of sortedKeys) {
      const value = rawQuery[key];
      if (Array.isArray(value)) {
        return false;
      }
      if (typeof value === 'string') {
        sortedParams.append(key, value);
      }
    }

    const expectedHash = hmacSha512Hex(hashSecret, sortedParams.toString());
    const expectedBuf = Buffer.from(expectedHash, 'utf8');
    const receivedBuf = Buffer.from(receivedHash, 'utf8');

    if (expectedBuf.length !== receivedBuf.length) {
      return false;
    }

    return timingSafeEqual(expectedBuf, receivedBuf);
  }

  private getStringParam(rawQuery: VnpayRawQuery, key: string): string | undefined {
    const value = rawQuery[key];
    return typeof value === 'string' ? value : undefined;
  }
}
