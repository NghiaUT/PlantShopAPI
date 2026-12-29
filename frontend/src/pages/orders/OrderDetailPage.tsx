import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  MessageSquarePlus,
  Package,
  Phone,
  Sparkles,
  Star,
  User,
  XCircle,
} from 'lucide-react';
import {
  cancelCustomerOrder,
  createReview,
  getCustomerOrderDetail,
} from '../../api/orders';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  CANCELLED_BY_LABELS,
  PAYMENT_METHOD_LABELS,
  PRODUCT_SIZE_LABELS,
  REVIEW_TAG_LABELS,
  formatDateTime,
  formatVnd,
  getApiErrorMessage,
} from '../../lib/format';
import { canCustomerCancelOrder } from '../../lib/order-transitions';
import {
  OrderStatus,
  ReviewTag,
  type OrderDetail,
  type OrderItem,
} from '../../types/api';
import {
  Badge,
  Button,
  Modal,
  OrderStatusBadge,
  PaymentStatusBadge,
  ProductTypeBadge,
  Spinner,
} from '../../components/ui';

const ALL_REVIEW_TAGS = Object.values(ReviewTag) as ReviewTag[];

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);

  const [reviewItem, setReviewItem] = useState<OrderItem | null>(null);
  const [rating, setRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<ReviewTag[]>([]);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const loadOrder = useCallback(async () => {
    if (!id) {
      setError('Mã đơn hàng không hợp lệ.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getCustomerOrderDetail(id);
      setOrder(data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Không thể tải chi tiết đơn hàng.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  const handleConfirmCancel = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!order) return;

    setCancelling(true);
    try {
      const updated = await cancelCustomerOrder(order.id, cancelReason);
      setOrder(updated);
      setCancelModalOpen(false);
      setCancelReason('');
      await refreshProfile();
      showToast({
        type: 'success',
        title: 'Đã hủy đơn hàng',
        description:
          order.usedPoints > 0
            ? `Đã hoàn lại ${order.usedPoints} Green Points vào tài khoản.`
            : undefined,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể hủy đơn hàng',
        description: getApiErrorMessage(err),
      });
    } finally {
      setCancelling(false);
    }
  };

  const openReviewModal = (item: OrderItem) => {
    setReviewItem(item);
    setRating(5);
    setSelectedTags([]);
    setComment('');
  };

  const toggleTag = (tag: ReviewTag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSubmitReview = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!reviewItem) return;

    setSubmittingReview(true);
    try {
      await createReview({
        orderItemId: reviewItem.id,
        rating,
        tags: selectedTags,
        comment,
      });
      setReviewItem(null);
      showToast({
        type: 'success',
        title: 'Cảm ơn bạn đã đánh giá!',
        description: 'Đánh giá của bạn đã được ghi nhận.',
      });
      await loadOrder();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Gửi đánh giá thất bại',
        description: getApiErrorMessage(err),
      });
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <Spinner label="Đang tải chi tiết đơn hàng..." />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error ?? 'Không tìm thấy đơn hàng.'}</p>
          <div className="mt-4 flex justify-center gap-3">
            <Link to="/orders">
              <Button variant="outline" size="sm">
                <ArrowLeft className="h-4 w-4" />
                Danh sách đơn hàng
              </Button>
            </Link>
            <Button variant="primary" size="sm" onClick={() => void loadOrder()}>
              Thử lại
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const canCancel = canCustomerCancelOrder(order);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/orders"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:text-forest-900"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại danh sách đơn hàng
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-forest-900">
              Đơn hàng #{order.id.slice(0, 8).toUpperCase()}
            </h1>
            <OrderStatusBadge status={order.orderStatus} />
            <PaymentStatusBadge status={order.paymentStatus} />
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Mã đầy đủ: <span className="font-mono">{order.id}</span> • Đặt lúc{' '}
            {formatDateTime(order.createdAt)}
          </p>
        </div>

        {canCancel && (
          <Button variant="danger" size="md" onClick={() => setCancelModalOpen(true)}>
            <XCircle className="h-4 w-4" />
            Hủy đơn hàng
          </Button>
        )}
      </div>

      {order.orderStatus === OrderStatus.CANCELLED && (
        <div className="mb-6 rounded-2xl border border-red-200 bg-red-50/80 p-4 text-sm text-red-900">
          <p className="font-semibold">
            Đơn hàng đã bị hủy bởi{' '}
            {order.cancelledBy ? CANCELLED_BY_LABELS[order.cancelledBy] : 'Hệ thống'}
          </p>
          <p className="mt-1 text-red-800">
            Lý do: {order.cancelReason?.trim() ? order.cancelReason : 'Không có ghi chú lý do.'}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <section className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-forest-900">
              <MapPin className="h-5 w-5 text-forest-700" />
              Thông tin nhận hàng & thanh toán
            </h2>

            <dl className="space-y-3 text-sm">
              <div className="flex items-start gap-2.5">
                <User className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <div>
                  <dt className="text-xs text-stone-500">Người nhận</dt>
                  <dd className="font-medium text-stone-900">{order.receiverName}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <Phone className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <div>
                  <dt className="text-xs text-stone-500">Số điện thoại</dt>
                  <dd className="font-medium text-stone-900">{order.phone}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <div>
                  <dt className="text-xs text-stone-500">Địa chỉ giao hàng</dt>
                  <dd className="font-medium text-stone-900">{order.address}</dd>
                </div>
              </div>

              <div className="flex items-start gap-2.5">
                <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                <div>
                  <dt className="text-xs text-stone-500">Phương thức thanh toán</dt>
                  <dd className="font-medium text-stone-900">
                    {PAYMENT_METHOD_LABELS[order.paymentMethod]}
                  </dd>
                </div>
              </div>

              {order.paymentExpiresAt && (
                <div className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-4 w-4 shrink-0 text-stone-400" />
                  <div>
                    <dt className="text-xs text-stone-500">Hạn thanh toán VNPay</dt>
                    <dd className="font-medium text-stone-900">
                      {formatDateTime(order.paymentExpiresAt)}
                    </dd>
                  </div>
                </div>
              )}
            </dl>
          </section>

          <section className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm">
            <h2 className="mb-4 flex items-center gap-2 text-base font-semibold text-forest-900">
              <Package className="h-5 w-5 text-forest-700" />
              Sản phẩm trong đơn ({order.items.length})
            </h2>

            <div className="divide-y divide-border-warm">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <ProductTypeBadge type={item.productType} />
                      {item.size && (
                        <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs text-stone-600">
                          {PRODUCT_SIZE_LABELS[item.size]}
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/products/${item.productId}`}
                      className="mt-1.5 block font-semibold text-stone-900 hover:text-forest-800"
                    >
                      {item.productName}
                    </Link>
                    <p className="mt-0.5 text-xs text-stone-500">
                      {formatVnd(item.unitPrice)} × {item.quantity}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:flex-col sm:items-end">
                    <p className="font-bold text-forest-900">
                      {formatVnd(item.unitPrice * item.quantity)}
                    </p>

                    {order.orderStatus === OrderStatus.DELIVERED &&
                      (item.isReviewed ? (
                        <Badge tone="green">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đã đánh giá
                        </Badge>
                      ) : (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openReviewModal(item)}
                        >
                          <MessageSquarePlus className="h-3.5 w-3.5" />
                          Viết đánh giá
                        </Button>
                      ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="lg:col-span-5">
          <div className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm lg:sticky lg:top-24">
            <h2 className="text-base font-semibold text-forest-900">Chi tiết thanh toán</h2>

            <div className="mt-4 space-y-3 border-b border-border-warm pb-4 text-sm">
              <div className="flex items-center justify-between text-stone-600">
                <span>Tiền hàng</span>
                <span className="font-medium text-stone-900">{formatVnd(order.subtotal)}</span>
              </div>

              <div className="flex items-center justify-between text-stone-600">
                <span>Phí vận chuyển</span>
                <span className="font-medium text-stone-900">
                  {order.shippingFee === 0 ? 'Miễn phí' : formatVnd(order.shippingFee)}
                </span>
              </div>

              <div className="flex items-center justify-between text-stone-600">
                <span>Giảm giá ({order.usedPoints} Green Points)</span>
                <span className="font-medium text-forest-800">
                  {order.discountAmount > 0 ? `-${formatVnd(order.discountAmount)}` : formatVnd(0)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-base font-semibold text-stone-900">Tổng thanh toán</span>
              <span className="text-2xl font-bold text-forest-900">
                {formatVnd(order.totalAmount)}
              </span>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-xl bg-sage-100/70 px-3.5 py-2.5 text-sm text-forest-900">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Sparkles className="h-4 w-4 text-forest-700" />
                Green Points tích lũy
              </span>
              <span className="font-bold">+{order.earnedPoints} điểm</span>
            </div>
          </div>
        </aside>
      </div>

      <Modal
        open={cancelModalOpen}
        onClose={() => !cancelling && setCancelModalOpen(false)}
        title="Xác nhận hủy đơn hàng"
        subtitle="Đơn hàng đang ở trạng thái chờ xử lý và chưa thanh toán."
      >
        <form id="cancel-order-form" onSubmit={handleConfirmCancel} className="space-y-4">
          <div>
            <label htmlFor="cancelReason" className="mb-1.5 block text-sm font-medium text-stone-700">
              Lý do hủy đơn (không bắt buộc)
            </label>
            <textarea
              id="cancelReason"
              rows={3}
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Ví dụ: Đổi địa chỉ giao hàng hoặc chọn lại loại cây khác..."
              className="w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={cancelling}
              onClick={() => setCancelModalOpen(false)}
            >
              Giữ lại đơn
            </Button>
            <Button type="submit" variant="danger" loading={cancelling}>
              Xác nhận hủy đơn
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={reviewItem !== null}
        onClose={() => !submittingReview && setReviewItem(null)}
        title="Đánh giá sản phẩm"
        subtitle={reviewItem?.productName}
      >
        <form onSubmit={handleSubmitReview} className="space-y-5">
          <div>
            <p className="mb-2 text-sm font-medium text-stone-700">Mức độ hài lòng (1–5 sao)</p>
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((value) => {
                const active = value <= rating;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-label={`${value} sao`}
                    onClick={() => setRating(value)}
                    className="rounded-lg p-1 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`h-7 w-7 ${
                        active
                          ? 'fill-amber-400 text-amber-500'
                          : 'fill-stone-100 text-stone-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="ml-2 text-sm font-semibold text-stone-700">{rating}/5 sao</span>
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-stone-700">Nhận xét nhanh (tùy chọn)</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_REVIEW_TAGS.map((tag) => {
                const checked = selectedTags.includes(tag);
                return (
                  <label
                    key={tag}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${
                      checked
                        ? 'border-forest-800 bg-sage-100/70 text-forest-900'
                        : 'border-border-warm bg-white text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleTag(tag)}
                      className="accent-forest-900"
                    />
                    <span>{REVIEW_TAG_LABELS[tag]}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="reviewComment" className="mb-1.5 block text-sm font-medium text-stone-700">
              Cảm nhận chi tiết (tối đa 1000 ký tự)
            </label>
            <textarea
              id="reviewComment"
              rows={4}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Chia sẻ tình trạng cây, cách đóng gói hoặc trải nghiệm giao hàng..."
              className="w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
            />
            <p className="mt-1 text-right text-xs text-stone-400">{comment.length}/1000</p>
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={submittingReview}
              onClick={() => setReviewItem(null)}
            >
              Hủy
            </Button>
            <Button type="submit" variant="primary" loading={submittingReview}>
              Gửi đánh giá
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
