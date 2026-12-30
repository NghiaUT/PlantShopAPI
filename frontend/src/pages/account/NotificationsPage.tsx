import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, Check, Clock } from 'lucide-react';
import { getNotifications, markNotificationRead } from '../../api/engagement';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, formatVnd, getApiErrorMessage } from '../../lib/format';
import { NotificationType, type NotificationItem, type PaginationMeta } from '../../types/api';
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  Spinner,
} from '../../components/ui';

export function NotificationsPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [page, setPage] = useState(1);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getNotifications(page, 15);
      setNotifications(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Không thể tải danh sách thông báo.'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const handleMarkRead = async (notification: NotificationItem) => {
    if (notification.isRead) return;
    setProcessingId(notification.id);
    try {
      const updated = await markNotificationRead(notification.id);
      setNotifications((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể cập nhật trạng thái thông báo',
        description: getApiErrorMessage(err),
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleViewProduct = async (notification: NotificationItem) => {
    const productId = notification.metadata?.productId;
    if (!productId) return;

    if (!notification.isRead) {
      setProcessingId(notification.id);
      try {
        await markNotificationRead(notification.id);
      } catch {
        // Still allow navigating to the product even if mark-read fails.
      } finally {
        setProcessingId(null);
      }
    }
    navigate(`/products/${productId}`);
  };

  const handleViewOrder = async (notification: NotificationItem) => {
    const orderId = notification.metadata?.orderId;
    if (!orderId) return;

    if (!notification.isRead) {
      setProcessingId(notification.id);
      try {
        await markNotificationRead(notification.id);
      } catch {
        // Still allow navigating to the order even if mark-read fails.
      } finally {
        setProcessingId(null);
      }
    }
    navigate(`/orders/${orderId}`);
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
          Thông báo của tôi
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Cập nhật tin tức khi sản phẩm trong danh sách yêu thích có hàng trở lại.
        </p>
      </div>

      {loading ? (
        <Spinner label="Đang tải thông báo..." />
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error}</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => void loadNotifications()}
          >
            Thử lại
          </Button>
        </div>
      ) : notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title="Chưa có thông báo nào"
          description="Khi cây bạn yêu thích được nhập hàng trở lại, PlantShop sẽ gửi thông báo tại đây."
          action={
            <Link to="/products">
              <Button variant="primary">Khám phá sản phẩm</Button>
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {notifications.map((n) => {
            const isProcessing = processingId === n.id;

            return (
              <div
                key={n.id}
                className={`rounded-2xl border p-4 transition-colors sm:p-5 ${
                  n.isRead
                    ? 'border-border-warm bg-white'
                    : 'border-forest-600/30 bg-sage-100/50'
                }`}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {!n.isRead && (
                        <span
                          aria-label="Chưa đọc"
                          className="h-2.5 w-2.5 shrink-0 rounded-full bg-forest-700"
                        />
                      )}
                      <h2 className="text-base font-semibold text-stone-900">{n.title}</h2>
                      {!n.isRead && <Badge tone="green">Mới</Badge>}
                    </div>

                    <p className="mt-1.5 text-sm leading-relaxed text-stone-700">{n.message}</p>

                    {n.type === NotificationType.AGENT_ORDER_PLACED && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium text-forest-800">
                        <Badge tone="blue">Agent đặt đơn</Badge>
                        <span>
                          {n.metadata?.tokenName ? `Token: ${n.metadata.tokenName}` : 'Đơn hàng từ Agent'}
                        </span>
                        {typeof n.metadata?.totalAmount === 'number' && (
                          <span>• Tổng tiền: {formatVnd(n.metadata.totalAmount)}</span>
                        )}
                      </div>
                    )}

                    <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-stone-500">
                      <Clock className="h-3.5 w-3.5" />
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    {!n.isRead && (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={isProcessing}
                        onClick={() => void handleMarkRead(n)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Đánh dấu đã đọc
                      </Button>
                    )}

                    {n.metadata?.productId && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isProcessing}
                        onClick={() => void handleViewProduct(n)}
                      >
                        Xem sản phẩm
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}

                    {n.type === NotificationType.AGENT_ORDER_PLACED && n.metadata?.orderId && (
                      <Button
                        variant="primary"
                        size="sm"
                        loading={isProcessing}
                        onClick={() => void handleViewOrder(n)}
                      >
                        Xem đơn hàng
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          <Pagination meta={meta} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}
