import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardList,
  ShoppingCart,
  Sparkles,
} from 'lucide-react';
import {
  archiveShoppingPlan,
  getShoppingPlanCheckoutPreview,
  getShoppingPlanDetail,
  getShoppingPlans,
} from '../../api/agent';
import { useCart, type CartItem } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import {
  LIGHT_LABELS,
  PRODUCT_SIZE_LABELS,
  PRODUCT_TYPE_LABELS,
  formatDateTime,
  formatVnd,
  getApiErrorMessage,
} from '../../lib/format';
import {
  ShoppingPlanItemAvailabilityStatus,
  ShoppingPlanStatus,
  type PaginationMeta,
  type ShoppingPlan,
  type ShoppingPlanCheckoutPreview,
  type ShoppingPlanListItem,
} from '../../types/api';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Spinner,
} from '../../components/ui';

const PLAN_STATUS_LABELS: Record<ShoppingPlanStatus, string> = {
  [ShoppingPlanStatus.DRAFT]: 'Bản nháp (DRAFT)',
  [ShoppingPlanStatus.CONVERTED]: 'Đã tạo đơn (CONVERTED)',
  [ShoppingPlanStatus.ARCHIVED]: 'Đã lưu trữ (ARCHIVED)',
};

const PLAN_STATUS_TONE: Record<ShoppingPlanStatus, 'blue' | 'green' | 'neutral'> = {
  [ShoppingPlanStatus.DRAFT]: 'blue',
  [ShoppingPlanStatus.CONVERTED]: 'green',
  [ShoppingPlanStatus.ARCHIVED]: 'neutral',
};

const AVAILABILITY_LABELS: Record<ShoppingPlanItemAvailabilityStatus, string> = {
  [ShoppingPlanItemAvailabilityStatus.OK]: 'Khả dụng',
  [ShoppingPlanItemAvailabilityStatus.INSUFFICIENT_STOCK]: 'Không đủ tồn kho',
  [ShoppingPlanItemAvailabilityStatus.NOT_AVAILABLE]: 'Ngừng kinh doanh',
};

const AVAILABILITY_TONE: Record<ShoppingPlanItemAvailabilityStatus, 'green' | 'amber' | 'red'> = {
  [ShoppingPlanItemAvailabilityStatus.OK]: 'green',
  [ShoppingPlanItemAvailabilityStatus.INSUFFICIENT_STOCK]: 'amber',
  [ShoppingPlanItemAvailabilityStatus.NOT_AVAILABLE]: 'red',
};

export function ShoppingPlansPage() {
  const { planId: routePlanId } = useParams<{ planId?: string }>();
  const navigate = useNavigate();
  const { items: currentCartItems, loadPlanItems } = useCart();
  const { showToast } = useToast();

  const [plans, setPlans] = useState<ShoppingPlanListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [statusFilter, setStatusFilter] = useState<ShoppingPlanStatus | undefined>(undefined);
  const [page, setPage] = useState(1);

  const [selectedPlan, setSelectedPlan] = useState<ShoppingPlan | null>(null);
  const [preview, setPreview] = useState<ShoppingPlanCheckoutPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);

  const loadPlans = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getShoppingPlans({ status: statusFilter, page, limit: 10 });
      setPlans(res.items);
      setMeta(res.meta);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tải danh sách kế hoạch mua sắm',
        description: getApiErrorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }, [page, showToast, statusFilter]);

  const loadPlanAndPreview = useCallback(
    async (planId: string) => {
      setDetailLoading(true);
      try {
        const [detail, checkoutPreview] = await Promise.all([
          getShoppingPlanDetail(planId),
          getShoppingPlanCheckoutPreview(planId),
        ]);
        setSelectedPlan(detail);
        setPreview(checkoutPreview);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Không thể tải chi tiết kế hoạch',
          description: getApiErrorMessage(err),
        });
      } finally {
        setDetailLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  useEffect(() => {
    if (routePlanId) {
      void loadPlanAndPreview(routePlanId);
    }
  }, [routePlanId, loadPlanAndPreview]);

  const handleArchivePlan = async (planId: string) => {
    setArchiving(true);
    try {
      const updated = await archiveShoppingPlan(planId);
      setSelectedPlan(updated);
      showToast({
        type: 'success',
        title: 'Đã lưu trữ kế hoạch mua sắm',
      });
      await Promise.all([loadPlans(), loadPlanAndPreview(planId)]);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể lưu trữ kế hoạch',
        description: getApiErrorMessage(err),
      });
    } finally {
      setArchiving(false);
    }
  };

  const performLoadIntoCart = () => {
    if (!selectedPlan) return;
    const mappedItems: CartItem[] = selectedPlan.items
      .filter((item) => item.isAvailable && item.stock > 0)
      .map((item) => ({
        productId: item.productId,
        name: item.productName,
        price: item.price,
        productType: item.productType,
        size: item.size,
        thumbnailUrl: null,
        stock: item.stock,
        quantity: Math.min(item.quantity, item.stock),
      }));

    if (mappedItems.length === 0) {
      showToast({
        type: 'error',
        title: 'Không có sản phẩm khả dụng',
        description: 'Tất cả sản phẩm trong kế hoạch hiện đã hết hàng hoặc ngừng kinh doanh.',
      });
      return;
    }

    loadPlanItems(selectedPlan.id, mappedItems);
    setConfirmReplaceOpen(false);
    navigate('/checkout');
  };

  const handleLoadIntoCartClick = () => {
    if (!selectedPlan) return;
    if (currentCartItems.length > 0) {
      setConfirmReplaceOpen(true);
      return;
    }
    performLoadIntoCart();
  };

  if (loading && plans.length === 0) {
    return <Spinner label="Đang tải kế hoạch mua sắm..." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
          <ClipboardList className="h-7 w-7 text-forest-800" />
          Kế hoạch mua sắm (Shopping Plans)
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Xem các kế hoạch do AI Agent đề xuất, kiểm tra báo giá live và nạp vào giỏ hàng để thanh toán.
        </p>
      </div>

      {/* Status filter tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={statusFilter === undefined ? 'primary' : 'outline'}
          size="sm"
          onClick={() => {
            setStatusFilter(undefined);
            setPage(1);
          }}
        >
          Tất cả ({statusFilter === undefined ? (meta?.totalItems ?? plans.length) : '…'})
        </Button>
        {Object.values(ShoppingPlanStatus).map((st) => (
          <Button
            key={st}
            variant={statusFilter === st ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              setStatusFilter(st);
              setPage(1);
            }}
          >
            {PLAN_STATUS_LABELS[st]}
          </Button>
        ))}
      </div>

      {plans.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="h-6 w-6" />}
          title="Chưa có kế hoạch mua sắm nào"
          description="Khi bạn nhờ AI Agent tư vấn không gian xanh qua MCP, kế hoạch mua sắm sẽ xuất hiện tại đây."
          action={
            <Link to="/agent-hub">
              <Button variant="primary">Mở Agent Hub</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left column - Plans list */}
          <div className="space-y-3 lg:col-span-5">
            {plans.map((plan) => {
              const isSelected = selectedPlan?.id === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => void loadPlanAndPreview(plan.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-colors ${
                    isSelected
                      ? 'border-forest-700 bg-sage-100/40'
                      : 'border-border-warm bg-white hover:border-forest-600'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-stone-900">{plan.title}</span>
                    <Badge tone={PLAN_STATUS_TONE[plan.status]}>{plan.status}</Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-500">
                    <span>{plan.itemCount} sản phẩm</span>
                    {plan.budgetVnd !== null && (
                      <span>Ngân sách: {formatVnd(plan.budgetVnd)}</span>
                    )}
                    <span>Cập nhật: {formatDateTime(plan.updatedAt)}</span>
                  </div>
                </button>
              );
            })}

            {meta && meta.totalPages > 1 && (
              <div className="pt-2">
                <Pagination meta={meta} onPageChange={(p) => setPage(p)} />
              </div>
            )}
          </div>

          {/* Right column - Selected plan detail & live checkout-preview */}
          <div className="rounded-2xl border border-border-warm bg-white p-6 lg:col-span-7">
            {detailLoading ? (
              <Spinner label="Đang tải chi tiết kế hoạch..." />
            ) : selectedPlan ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-warm pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-stone-900">
                        {selectedPlan.title}
                      </h2>
                      <Badge tone={PLAN_STATUS_TONE[selectedPlan.status]}>
                        {PLAN_STATUS_LABELS[selectedPlan.status]}
                      </Badge>
                    </div>
                    {selectedPlan.notes && (
                      <p className="mt-1.5 text-sm text-stone-600">{selectedPlan.notes}</p>
                    )}
                  </div>
                </div>

                {/* Space profile & budget */}
                {(selectedPlan.spaceProfile || selectedPlan.budgetVnd !== null) && (
                  <div className="flex flex-wrap gap-2">
                    {selectedPlan.spaceProfile?.lightRequirement && (
                      <Badge tone="neutral">
                        Ánh sáng: {LIGHT_LABELS[selectedPlan.spaceProfile.lightRequirement]}
                      </Badge>
                    )}
                    {typeof selectedPlan.spaceProfile?.hasPets === 'boolean' && (
                      <Badge tone={selectedPlan.spaceProfile.hasPets ? 'amber' : 'neutral'}>
                        {selectedPlan.spaceProfile.hasPets ? 'Có thú cưng' : 'Không có thú cưng'}
                      </Badge>
                    )}
                    {selectedPlan.spaceProfile?.wateringIntervalDays && (
                      <Badge tone="neutral">
                        Tưới mỗi {selectedPlan.spaceProfile.wateringIntervalDays} ngày
                      </Badge>
                    )}
                    {selectedPlan.budgetVnd !== null && (
                      <Badge
                        tone={
                          preview?.isWithinBudget === false
                            ? 'red'
                            : preview?.isWithinBudget === true
                              ? 'green'
                              : 'neutral'
                        }
                      >
                        Ngân sách: {formatVnd(selectedPlan.budgetVnd)}
                        {preview?.isWithinBudget === false ? ' (Vượt ngân sách)' : ''}
                      </Badge>
                    )}
                  </div>
                )}

                {/* Plan items + live availability */}
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-stone-800">
                    Danh sách sản phẩm ({selectedPlan.items.length})
                  </h3>
                  {selectedPlan.items.map((item) => {
                    const previewItem = preview?.items.find((p) => p.productId === item.productId);
                    const availStatus = previewItem?.availabilityStatus;

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-border-warm bg-stone-50/50 p-3.5 text-sm"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Link
                              to={`/products/${item.productId}`}
                              className="font-semibold text-forest-900 hover:underline"
                            >
                              {item.productName}
                            </Link>
                            <p className="mt-0.5 text-xs text-stone-500">
                              {PRODUCT_TYPE_LABELS[item.productType]}
                              {item.size ? ` • ${PRODUCT_SIZE_LABELS[item.size]}` : ''} • SL:{' '}
                              {item.quantity} × {formatVnd(previewItem?.unitPrice ?? item.price)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {availStatus && (
                              <Badge tone={AVAILABILITY_TONE[availStatus]}>
                                {AVAILABILITY_LABELS[availStatus]} (Kho:{' '}
                                {previewItem?.availableStock ?? item.stock})
                              </Badge>
                            )}
                          </div>
                        </div>

                        {item.rationale && (
                          <p className="mt-2 flex items-start gap-1.5 text-xs text-forest-900">
                            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forest-700" />
                            <span>{item.rationale}</span>
                          </p>
                        )}

                        {item.warnings.length > 0 && (
                          <ul className="mt-1.5 space-y-1">
                            {item.warnings.map((w, idx) => (
                              <li
                                key={idx}
                                className="flex items-start gap-1.5 text-xs text-amber-800"
                              >
                                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                                <span>{w}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Live Pricing Summary */}
                {preview && (
                  <div className="rounded-xl border border-border-warm bg-sage-100/40 p-4 text-sm">
                    <div className="flex items-center justify-between text-stone-600">
                      <span>Tạm tính</span>
                      <span>{formatVnd(preview.pricing.subtotal)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-stone-600">
                      <span>Phí giao hàng dự kiến</span>
                      <span>
                        {preview.pricing.shippingFee === 0
                          ? 'Miễn phí'
                          : formatVnd(preview.pricing.shippingFee)}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between border-t border-border-warm pt-2 font-semibold text-forest-900">
                      <span>Tổng thanh toán dự kiến</span>
                      <span className="text-base">{formatVnd(preview.pricing.totalAmount)}</span>
                    </div>
                    <p className="mt-1 text-xs text-stone-500">
                      Điểm thưởng dự kiến: +{preview.pricing.earnedPoints} Green Points •{' '}
                      {preview.canCheckout ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Sẵn sàng thanh toán
                        </span>
                      ) : (
                        <span className="font-medium text-amber-700">
                          Một số sản phẩm cần kiểm tra tồn kho trước khi đặt
                        </span>
                      )}
                    </p>
                  </div>
                )}

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {selectedPlan.status === ShoppingPlanStatus.DRAFT && (
                    <>
                      <Button type="button" onClick={handleLoadIntoCartClick}>
                        <ShoppingCart className="h-4 w-4" />
                        Nạp vào giỏ
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        loading={archiving}
                        onClick={() => void handleArchivePlan(selectedPlan.id)}
                      >
                        <Archive className="h-4 w-4" />
                        Lưu trữ
                      </Button>
                    </>
                  )}

                  {selectedPlan.status === ShoppingPlanStatus.CONVERTED &&
                    selectedPlan.convertedOrderId && (
                      <Link to={`/orders/${selectedPlan.convertedOrderId}`}>
                        <Button variant="primary">Xem đơn hàng đã tạo</Button>
                      </Link>
                    )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-stone-500">
                Chọn một kế hoạch mua sắm ở cột bên trái để xem chi tiết báo giá live và nạp vào giỏ hàng.
              </p>
            )}
          </div>
        </div>
      )}

      {/* Confirm replace cart modal */}
      <Modal
        open={confirmReplaceOpen}
        onClose={() => setConfirmReplaceOpen(false)}
        title="Thay thế giỏ hàng hiện tại?"
        subtitle="Giỏ hàng của bạn đang có sản phẩm."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmReplaceOpen(false)}>
              Hủy
            </Button>
            <Button variant="primary" onClick={performLoadIntoCart}>
              Nạp kế hoạch vào giỏ
            </Button>
          </>
        }
      >
        <p className="text-sm text-stone-600">
          Thao tác <strong>Nạp vào giỏ</strong> sẽ thay thế {currentCartItems.length} loại sản phẩm hiện có trong giỏ bằng các sản phẩm khả dụng từ kế hoạch{' '}
          <strong>{selectedPlan?.title}</strong> và chuyển sang trang thanh toán.
        </p>
      </Modal>
    </div>
  );
}
