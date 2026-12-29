import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Calendar, CreditCard, Package } from 'lucide-react';
import { getCustomerOrders } from '../../api/orders';
import {
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatDateTime,
  formatVnd,
  getApiErrorMessage,
} from '../../lib/format';
import { OrderStatus, type OrderListItem, type PaginationMeta } from '../../types/api';
import {
  Button,
  EmptyState,
  OrderStatusBadge,
  Pagination,
  PaymentStatusBadge,
  Spinner,
} from '../../components/ui';

type StatusTab = 'ALL' | OrderStatus;

const STATUS_TABS: Array<{ value: StatusTab; label: string }> = [
  { value: 'ALL', label: 'Tất cả' },
  { value: OrderStatus.PENDING, label: ORDER_STATUS_LABELS[OrderStatus.PENDING] },
  { value: OrderStatus.CONFIRMED, label: ORDER_STATUS_LABELS[OrderStatus.CONFIRMED] },
  { value: OrderStatus.SHIPPING, label: ORDER_STATUS_LABELS[OrderStatus.SHIPPING] },
  { value: OrderStatus.DELIVERED, label: ORDER_STATUS_LABELS[OrderStatus.DELIVERED] },
  { value: OrderStatus.CANCELLED, label: ORDER_STATUS_LABELS[OrderStatus.CANCELLED] },
];

export function OrdersPage() {
  const [statusTab, setStatusTab] = useState<StatusTab>('ALL');
  const [page, setPage] = useState(1);
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getCustomerOrders({
        orderStatus: statusTab === 'ALL' ? undefined : statusTab,
        page,
        limit: 10,
      });
      setOrders(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Không thể tải danh sách đơn hàng.'));
    } finally {
      setLoading(false);
    }
  }, [statusTab, page]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleTabChange = (nextTab: StatusTab) => {
    setStatusTab(nextTab);
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
          Đơn hàng của tôi
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Theo dõi trạng thái xử lý, thanh toán và đánh giá sản phẩm đã nhận.
        </p>
      </div>

      <div className="mb-6 flex gap-2 overflow-x-auto pb-1">
        {STATUS_TABS.map((tab) => {
          const active = statusTab === tab.value;
          return (
            <button
              key={tab.value}
              type="button"
              onClick={() => handleTabChange(tab.value)}
              className={`shrink-0 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-forest-900 bg-forest-900 text-white'
                  : 'border-border-warm bg-white text-stone-700 hover:bg-sage-100/60'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <Spinner label="Đang tải đơn hàng..." />
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void loadOrders()}>
            Thử lại
          </Button>
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="Chưa có đơn hàng nào"
          description={
            statusTab === 'ALL'
              ? 'Bạn chưa đặt đơn hàng nào tại PlantShop.'
              : `Không có đơn hàng nào ở trạng thái "${ORDER_STATUS_LABELS[statusTab]}".`
          }
          action={
            <Link to="/products">
              <Button variant="primary">Khám phá cây cảnh</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-border-warm bg-white p-5 shadow-sm transition-shadow hover:shadow-md sm:flex-row sm:items-center"
            >
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono text-sm font-bold text-forest-900">
                    #{order.id.slice(0, 8).toUpperCase()}
                  </span>
                  <OrderStatusBadge status={order.orderStatus} />
                  <PaymentStatusBadge status={order.paymentStatus} />
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-500">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDateTime(order.createdAt)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <CreditCard className="h-3.5 w-3.5" />
                    {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                  </span>
                </div>

                <p className="truncate text-sm text-stone-700">
                  Người nhận: <span className="font-medium">{order.receiverName}</span> —{' '}
                  {order.address}
                </p>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-border-warm pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                <div className="sm:text-right">
                  <p className="text-xs text-stone-500">Tổng thanh toán</p>
                  <p className="text-lg font-bold text-forest-900">
                    {formatVnd(order.totalAmount)}
                  </p>
                </div>

                <Link to={`/orders/${order.id}`}>
                  <Button variant="outline" size="sm">
                    Xem chi tiết
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </div>
          ))}

          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
