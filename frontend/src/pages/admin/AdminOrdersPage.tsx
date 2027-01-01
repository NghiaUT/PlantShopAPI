import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Eye, ShoppingCart, XCircle } from 'lucide-react';
import {
  confirmOrderRefund,
  getAdminOrderDetail,
  getAdminOrders,
  updateAdminOrderStatus,
} from '../../api/admin';
import {
  Button,
  EmptyState,
  Modal,
  OrderStatusBadge,
  Pagination,
  PaymentStatusBadge,
  ProductTypeBadge,
  Spinner,
} from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import {
  CANCELLED_BY_LABELS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  PRODUCT_SIZE_LABELS,
  formatDateTime,
  formatVnd,
  getApiErrorMessage,
} from '../../lib/format';
import {
  canAdminConfirmRefund,
  getAdminAvailableOrderActions,
  type AdminOrderAction,
} from '../../lib/order-transitions';
import {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  type OrderDetail,
  type OrderListItem,
  type PaginationMeta,
} from '../../types/api';

export function AdminOrdersPage() {
  const { showToast } = useToast();

  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [orderStatus, setOrderStatus] = useState<OrderStatus | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [page, setPage] = useState(1);

  // Detail & Action Modal
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDetail, setOrderDetail] = useState<OrderDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [processingAction, setProcessingAction] = useState(false);

  // Cancel Reason Prompt
  const [pendingCancelAction, setPendingCancelAction] = useState<AdminOrderAction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getAdminOrders({
        orderStatus,
        paymentStatus,
        paymentMethod,
        page,
        limit: 12,
      });
      setOrders(res.items);
      setMeta(res.meta);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Không thể tải danh sách đơn hàng.'));
    } finally {
      setLoading(false);
    }
  }, [orderStatus, paymentStatus, paymentMethod, page]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const openDetailModal = async (orderId: string) => {
    setSelectedOrderId(orderId);
    setOrderDetail(null);
    setDetailError(null);
    setPendingCancelAction(null);
    setCancelReason('');
    setCancelReasonError(null);
    setLoadingDetail(true);
    try {
      const detail = await getAdminOrderDetail(orderId);
      setOrderDetail(detail);
    } catch (err) {
      setDetailError(getApiErrorMessage(err, 'Không thể tải chi tiết đơn hàng.'));
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeDetailModal = () => {
    if (processingAction) return;
    setSelectedOrderId(null);
    setOrderDetail(null);
    setDetailError(null);
    setPendingCancelAction(null);
    setCancelReason('');
    setCancelReasonError(null);
  };

  const handleResetFilters = () => {
    setOrderStatus('');
    setPaymentStatus('');
    setPaymentMethod('');
    setPage(1);
  };

  const executeStatusChange = async (action: AdminOrderAction, reason?: string) => {
    if (!orderDetail) return;
    setProcessingAction(true);
    setDetailError(null);
    try {
      const updated = await updateAdminOrderStatus(orderDetail.id, {
        status: action.targetStatus,
        ...(reason ? { cancelReason: reason } : {}),
      });
      setOrderDetail(updated);
      setPendingCancelAction(null);
      setCancelReason('');
      setCancelReasonError(null);
      showToast({
        type: 'success',
        title: 'Cập nhật đơn hàng thành công',
        description: `Đơn #${updated.id.slice(0, 8).toUpperCase()} → ${ORDER_STATUS_LABELS[updated.orderStatus]}`,
      });
      await fetchOrders();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể cập nhật trạng thái đơn hàng.');
      setDetailError(message);
      showToast({ type: 'error', title: 'Thao tác thất bại', description: message });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleActionClick = (action: AdminOrderAction) => {
    if (action.requiresCancelReason) {
      setPendingCancelAction(action);
      setCancelReason('');
      setCancelReasonError(null);
      return;
    }
    void executeStatusChange(action);
  };

  const handleConfirmCancel = () => {
    if (!pendingCancelAction) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      setCancelReasonError('Vui lòng nhập lý do hủy đơn hàng.');
      return;
    }
    void executeStatusChange(pendingCancelAction, trimmed);
  };

  const handleConfirmRefund = async () => {
    if (!orderDetail) return;
    setProcessingAction(true);
    setDetailError(null);
    try {
      const updated = await confirmOrderRefund(orderDetail.id);
      setOrderDetail(updated);
      showToast({
        type: 'success',
        title: 'Đã xác nhận hoàn tiền',
        description: `Đơn #${updated.id.slice(0, 8).toUpperCase()} đã chuyển sang trạng thái Đã hoàn tiền.`,
      });
      await fetchOrders();
    } catch (err) {
      const message = getApiErrorMessage(err, 'Không thể xác nhận hoàn tiền.');
      setDetailError(message);
      showToast({ type: 'error', title: 'Xác nhận hoàn tiền thất bại', description: message });
    } finally {
      setProcessingAction(false);
    }
  };

  const availableActions = orderDetail ? getAdminAvailableOrderActions(orderDetail) : [];
  const showRefundButton = orderDetail ? canAdminConfirmRefund(orderDetail) : false;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-forest-900">Quản lý đơn hàng</h1>
        <p className="mt-1 text-sm text-stone-600">
          Theo dõi, xác nhận giao hàng, hủy đơn và xác nhận hoàn tiền VNPay.
        </p>
      </div>

      {/* Bộ lọc */}
      <div className="rounded-2xl border border-border-warm bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            value={orderStatus}
            onChange={(e) => {
              setOrderStatus(e.target.value as OrderStatus | '');
              setPage(1);
            }}
            aria-label="Lọc theo trạng thái đơn"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả trạng thái đơn</option>
            {Object.values(OrderStatus).map((status) => (
              <option key={status} value={status}>
                {ORDER_STATUS_LABELS[status]}
              </option>
            ))}
          </select>

          <select
            value={paymentStatus}
            onChange={(e) => {
              setPaymentStatus(e.target.value as PaymentStatus | '');
              setPage(1);
            }}
            aria-label="Lọc theo trạng thái thanh toán"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả trạng thái thanh toán</option>
            {Object.values(PaymentStatus).map((status) => (
              <option key={status} value={status}>
                {PAYMENT_STATUS_LABELS[status]}
              </option>
            ))}
          </select>

          <select
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value as PaymentMethod | '');
              setPage(1);
            }}
            aria-label="Lọc theo phương thức thanh toán"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả phương thức</option>
            {Object.values(PaymentMethod).map((method) => (
              <option key={method} value={method}>
                {PAYMENT_METHOD_LABELS[method]}
              </option>
            ))}
          </select>
        </div>

        {(orderStatus || paymentStatus || paymentMethod) && (
          <div className="mt-3 flex items-center justify-between border-t border-border-warm pt-2.5 text-xs text-stone-500">
            <span>Đang lọc danh sách đơn hàng</span>
            <button
              type="button"
              onClick={handleResetFilters}
              className="font-medium text-forest-800 hover:underline"
            >
              Xóa bộ lọc
            </button>
          </div>
        )}
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{loadError}</span>
          <Button variant="outline" size="sm" onClick={() => void fetchOrders()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border-warm bg-white">
          <Spinner label="Đang tải danh sách đơn hàng..." />
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-6 w-6" />}
          title="Chưa có đơn hàng phù hợp"
          description="Không có đơn hàng nào khớp với điều kiện lọc hiện tại."
        />
      ) : (
        <div className="rounded-2xl border border-border-warm bg-white p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border-warm text-left text-sm">
              <thead className="bg-stone-50/80 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Mã đơn</th>
                  <th className="px-4 py-3">Khách nhận</th>
                  <th className="px-4 py-3">Thanh toán</th>
                  <th className="px-4 py-3">Trạng thái đơn</th>
                  <th className="px-4 py-3">Trạng thái TT</th>
                  <th className="px-4 py-3">Tổng tiền</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {orders.map((order) => (
                  <tr key={order.id} className="transition-colors hover:bg-stone-50/60">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <code className="rounded bg-stone-100 px-2 py-0.5 text-xs font-semibold text-stone-800">
                        #{order.id.slice(0, 8).toUpperCase()}
                      </code>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-stone-900">{order.receiverName}</p>
                      <p className="text-xs text-stone-500">{order.phone}</p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-stone-700 whitespace-nowrap">
                      {order.paymentMethod}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <OrderStatusBadge status={order.orderStatus} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <PaymentStatusBadge status={order.paymentStatus} />
                    </td>
                    <td className="px-4 py-3 font-semibold text-forest-900 whitespace-nowrap">
                      {formatVnd(order.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-stone-600 whitespace-nowrap">
                      {formatDateTime(order.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openDetailModal(order.id)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Chi tiết / Xử lý
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination meta={meta} onPageChange={(nextPage) => setPage(nextPage)} />
        </div>
      )}

      {/* Modal Chi tiết & Xử lý đơn */}
      <Modal
        open={Boolean(selectedOrderId)}
        onClose={closeDetailModal}
        title={
          orderDetail
            ? `Đơn hàng #${orderDetail.id.slice(0, 8).toUpperCase()}`
            : 'Chi tiết đơn hàng'
        }
        subtitle={
          orderDetail ? `Đặt lúc ${formatDateTime(orderDetail.createdAt)}` : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          <Button variant="outline" onClick={closeDetailModal} disabled={processingAction}>
            Đóng
          </Button>
        }
      >
        {loadingDetail ? (
          <Spinner label="Đang tải chi tiết đơn hàng..." />
        ) : detailError && !orderDetail ? (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {detailError}
          </div>
        ) : orderDetail ? (
          <div className="space-y-5">
            {detailError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {detailError}
              </div>
            )}

            {/* Trạng thái & Thông tin nhận hàng */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-border-warm bg-stone-50/70 p-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Thông tin nhận hàng
                </p>
                <p className="text-sm font-semibold text-stone-900">{orderDetail.receiverName}</p>
                <p className="text-sm text-stone-700">SĐT: {orderDetail.phone}</p>
                <p className="text-sm text-stone-700">Địa chỉ: {orderDetail.address}</p>
              </div>

              <div className="rounded-2xl border border-border-warm bg-stone-50/70 p-4 space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Trạng thái &amp; Thanh toán
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <OrderStatusBadge status={orderDetail.orderStatus} />
                  <PaymentStatusBadge status={orderDetail.paymentStatus} />
                </div>
                <p className="text-xs text-stone-600">
                  Phương thức: <span className="font-medium text-stone-900">{PAYMENT_METHOD_LABELS[orderDetail.paymentMethod]}</span>
                </p>
                {orderDetail.cancelReason && (
                  <div className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                    <p className="font-semibold">
                      Đã hủy bởi{' '}
                      {orderDetail.cancelledBy
                        ? CANCELLED_BY_LABELS[orderDetail.cancelledBy]
                        : '—'}
                    </p>
                    <p className="mt-0.5">Lý do: {orderDetail.cancelReason}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Danh sách sản phẩm */}
            <div className="overflow-hidden rounded-2xl border border-border-warm">
              <div className="border-b border-border-warm bg-stone-50/80 px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                Sản phẩm trong đơn ({orderDetail.items.length})
              </div>
              <div className="divide-y divide-border-warm">
                {orderDetail.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-stone-900">{item.productName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <ProductTypeBadge type={item.productType} />
                        {item.size && (
                          <span className="text-xs text-stone-500">
                            Kích thước: {PRODUCT_SIZE_LABELS[item.size]}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-stone-500">
                        {formatVnd(item.unitPrice)} × {item.quantity}
                      </p>
                      <p className="font-semibold text-stone-900">
                        {formatVnd(item.unitPrice * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Bảng tiền */}
            <div className="rounded-2xl border border-border-warm bg-stone-50/60 p-4 text-sm space-y-2">
              <div className="flex justify-between text-stone-600">
                <span>Tạm tính</span>
                <span>{formatVnd(orderDetail.subtotal)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Phí vận chuyển</span>
                <span>{formatVnd(orderDetail.shippingFee)}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>Giảm giá Green Points ({orderDetail.usedPoints} điểm)</span>
                <span className="text-forest-800">-{formatVnd(orderDetail.discountAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-border-warm pt-2 text-base font-bold text-forest-900">
                <span>Tổng thanh toán</span>
                <span>{formatVnd(orderDetail.totalAmount)}</span>
              </div>
              <div className="flex justify-between text-xs text-stone-500">
                <span>Điểm thưởng nhận được khi giao thành công</span>
                <span className="font-medium text-forest-800">+{orderDetail.earnedPoints} điểm</span>
              </div>
            </div>

            {/* Xác nhận hoàn tiền VNPay */}
            {showRefundButton && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <div className="text-sm text-amber-900">
                  <p className="font-semibold">Đơn hàng đang chờ xác nhận hoàn tiền</p>
                  <p className="mt-0.5 text-xs text-amber-800">
                    Sau khi đã hoàn tiền thủ công cho khách qua VNPay, nhấn xác nhận để cập nhật
                    trạng thái sang Đã hoàn tiền.
                  </p>
                </div>
                <Button
                  onClick={() => void handleConfirmRefund()}
                  loading={processingAction}
                  className="bg-amber-700 hover:bg-amber-800"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Xác nhận đã hoàn tiền
                </Button>
              </div>
            )}

            {/* Các hành động chuyển trạng thái hợp lệ */}
            {availableActions.length > 0 && (
              <div className="space-y-3 rounded-2xl border border-border-warm bg-white p-4">
                <p className="text-sm font-semibold text-stone-900">Xử lý trạng thái đơn hàng</p>
                <div className="flex flex-wrap gap-2.5">
                  {availableActions.map((action) => (
                    <Button
                      key={action.targetStatus}
                      variant={action.variant === 'danger' ? 'danger' : 'primary'}
                      disabled={processingAction}
                      loading={processingAction && !pendingCancelAction}
                      onClick={() => handleActionClick(action)}
                    >
                      {action.variant === 'danger' && <XCircle className="h-4 w-4" />}
                      {action.label}
                    </Button>
                  ))}
                </div>

                {pendingCancelAction && (
                  <div className="mt-3 space-y-3 rounded-xl border border-red-200 bg-red-50/70 p-3.5">
                    <div>
                      <label
                        htmlFor="order-cancel-reason"
                        className="block text-sm font-medium text-red-900"
                      >
                        Lý do hủy đơn hàng <span className="text-red-600">*</span>
                      </label>
                      <textarea
                        id="order-cancel-reason"
                        rows={2}
                        value={cancelReason}
                        onChange={(e) => {
                          setCancelReason(e.target.value);
                          if (cancelReasonError) setCancelReasonError(null);
                        }}
                        placeholder="Nhập lý do hủy đơn (bắt buộc)..."
                        className="mt-1.5 w-full rounded-xl border border-red-200 bg-white px-3 py-2 text-sm text-stone-900 focus:border-red-500 focus:outline-none"
                      />
                      {cancelReasonError && (
                        <p className="mt-1 text-xs font-medium text-red-600">
                          {cancelReasonError}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={processingAction}
                        onClick={() => {
                          setPendingCancelAction(null);
                          setCancelReason('');
                          setCancelReasonError(null);
                        }}
                      >
                        Hủy bỏ
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        loading={processingAction}
                        onClick={handleConfirmCancel}
                      >
                        Xác nhận hủy đơn
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
