import { OrderStatus, PaymentMethod, PaymentStatus, type OrderListItem } from '../types/api';

export interface AdminOrderAction {
  targetStatus: OrderStatus;
  label: string;
  variant: 'primary' | 'danger';
  requiresCancelReason: boolean;
}

export function canCustomerCancelOrder(
  order: Pick<OrderListItem, 'orderStatus' | 'paymentStatus'>,
): boolean {
  return order.orderStatus === OrderStatus.PENDING && order.paymentStatus === PaymentStatus.UNPAID;
}

export function canAdminConfirmRefund(
  order: Pick<OrderListItem, 'orderStatus' | 'paymentStatus'>,
): boolean {
  return (
    order.orderStatus === OrderStatus.CANCELLED &&
    order.paymentStatus === PaymentStatus.REFUND_PENDING
  );
}

export function getAdminAvailableOrderActions(
  order: Pick<OrderListItem, 'paymentMethod' | 'orderStatus' | 'paymentStatus'>,
): AdminOrderAction[] {
  const { paymentMethod, orderStatus, paymentStatus } = order;

  if (orderStatus === OrderStatus.DELIVERED || orderStatus === OrderStatus.CANCELLED) {
    return [];
  }

  if (paymentMethod === PaymentMethod.COD && paymentStatus === PaymentStatus.UNPAID) {
    if (orderStatus === OrderStatus.PENDING) {
      return [
        { targetStatus: OrderStatus.CONFIRMED, label: 'Xác nhận đơn', variant: 'primary', requiresCancelReason: false },
        { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn', variant: 'danger', requiresCancelReason: true },
      ];
    }
    if (orderStatus === OrderStatus.CONFIRMED) {
      return [
        { targetStatus: OrderStatus.SHIPPING, label: 'Bắt đầu giao hàng', variant: 'primary', requiresCancelReason: false },
        { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn', variant: 'danger', requiresCancelReason: true },
      ];
    }
    if (orderStatus === OrderStatus.SHIPPING) {
      return [
        { targetStatus: OrderStatus.DELIVERED, label: 'Hoàn tất giao hàng', variant: 'primary', requiresCancelReason: false },
        { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn', variant: 'danger', requiresCancelReason: true },
      ];
    }
  }

  if (paymentMethod === PaymentMethod.VNPAY) {
    if (orderStatus === OrderStatus.PENDING && paymentStatus === PaymentStatus.UNPAID) {
      return [
        { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn (chưa thanh toán)', variant: 'danger', requiresCancelReason: true },
      ];
    }
    if (paymentStatus === PaymentStatus.PAID) {
      if (orderStatus === OrderStatus.PENDING) {
        return [
          { targetStatus: OrderStatus.CONFIRMED, label: 'Xác nhận đơn', variant: 'primary', requiresCancelReason: false },
          { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn (sẽ chờ hoàn tiền)', variant: 'danger', requiresCancelReason: true },
        ];
      }
      if (orderStatus === OrderStatus.CONFIRMED) {
        return [
          { targetStatus: OrderStatus.SHIPPING, label: 'Bắt đầu giao hàng', variant: 'primary', requiresCancelReason: false },
          { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn (sẽ chờ hoàn tiền)', variant: 'danger', requiresCancelReason: true },
        ];
      }
      if (orderStatus === OrderStatus.SHIPPING) {
        return [
          { targetStatus: OrderStatus.DELIVERED, label: 'Hoàn tất giao hàng', variant: 'primary', requiresCancelReason: false },
          { targetStatus: OrderStatus.CANCELLED, label: 'Hủy đơn (sẽ chờ hoàn tiền)', variant: 'danger', requiresCancelReason: true },
        ];
      }
    }
  }

  return [];
}
