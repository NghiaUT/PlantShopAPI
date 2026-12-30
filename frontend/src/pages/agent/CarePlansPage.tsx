import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Droplets,
  Leaf,
  Pencil,
  Plus,
  Scissors,
  Sparkles,
  Sprout,
  StickyNote,
  Trash2,
} from 'lucide-react';
import {
  createCareLog,
  createCarePlan,
  deleteCarePlan,
  getCarePlanDetail,
  getCarePlans,
  getDueCarePlans,
  updateCarePlan,
} from '../../api/agent';
import { getProducts } from '../../api/catalog';
import { getCustomerOrderDetail, getCustomerOrders } from '../../api/orders';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, getApiErrorMessage } from '../../lib/format';
import {
  CareActionType,
  OrderStatus,
  ProductType,
  type CarePlan,
  type CarePlanDetail,
  type DueCarePlanItem,
  type PaginationMeta,
  type PublicProductListItem,
} from '../../types/api';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  Spinner,
} from '../../components/ui';

type CareTab = 'due' | 'all';
type CreateSourceMode = 'orderItem' | 'product';

interface DeliveredPlantOption {
  orderItemId: string;
  orderId: string;
  productName: string;
  orderDate: string;
}

const CARE_ACTION_LABELS: Record<CareActionType, string> = {
  [CareActionType.WATER]: 'Tưới nước',
  [CareActionType.FERTILIZE]: 'Bón phân',
  [CareActionType.PRUNE]: 'Tỉa cành',
  [CareActionType.MIST]: 'Phun sương',
  [CareActionType.NOTE]: 'Ghi chú',
};

export function CarePlansPage() {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<CareTab>('due');
  const [gardenStatusFilter, setGardenStatusFilter] = useState<'active' | 'paused'>('active');
  const [duePlans, setDuePlans] = useState<DueCarePlanItem[]>([]);
  const [allPlans, setAllPlans] = useState<CarePlan[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [checkingInId, setCheckingInId] = useState<string | null>(null);

  // Detail modal
  const [selectedDetail, setSelectedDetail] = useState<CarePlanDetail | null>(null);
  const [detailNote, setDetailNote] = useState('');
  const [detailAction, setDetailAction] = useState<CareActionType>(CareActionType.WATER);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<CreateSourceMode>('orderItem');
  const [deliveredOptions, setDeliveredOptions] = useState<DeliveredPlantOption[]>([]);
  const [plantProducts, setPlantProducts] = useState<PublicProductListItem[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(false);
  const [selectedOrderItemId, setSelectedOrderItemId] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [createNickname, setCreateNickname] = useState('');
  const [createInterval, setCreateInterval] = useState('3');
  const [createLightNote, setCreateLightNote] = useState('');
  const [createCareTips, setCreateCareTips] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit modal
  const [editTarget, setEditTarget] = useState<CarePlan | null>(null);
  const [editNickname, setEditNickname] = useState('');
  const [editInterval, setEditInterval] = useState('3');
  const [editLightNote, setEditLightNote] = useState('');
  const [editCareTips, setEditCareTips] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);
  const [updating, setUpdating] = useState(false);

  // Delete confirm modal
  const [deleteTarget, setDeleteTarget] = useState<CarePlan | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadCarePlans = useCallback(async () => {
    setLoading(true);
    try {
      if (activeTab === 'due') {
        const res = await getDueCarePlans({ page, limit: 12 });
        setDuePlans(res.items);
        setMeta(res.meta);
      } else {
        const res = await getCarePlans({
          isActive: gardenStatusFilter === 'active',
          page,
          limit: 12,
        });
        setAllPlans(res.items);
        setMeta(res.meta);
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tải lịch chăm sóc cây',
        description: getApiErrorMessage(err),
      });
    } finally {
      setLoading(false);
    }
  }, [activeTab, gardenStatusFilter, page, showToast]);

  useEffect(() => {
    void loadCarePlans();
  }, [loadCarePlans]);

  const loadCreateSources = async () => {
    setSourcesLoading(true);
    try {
      const [ordersRes, productsRes] = await Promise.all([
        getCustomerOrders({ orderStatus: OrderStatus.DELIVERED, page: 1, limit: 10 }),
        getProducts({ productType: ProductType.PLANT, page: 1, limit: 50 }),
      ]);

      setPlantProducts(productsRes.items);
      if (productsRes.items.length > 0 && !selectedProductId) {
        setSelectedProductId(productsRes.items[0].id);
      }

      if (ordersRes.items.length > 0) {
        const details = await Promise.all(
          ordersRes.items.map((o) => getCustomerOrderDetail(o.id)),
        );
        const plantItems: DeliveredPlantOption[] = [];
        for (const order of details) {
          for (const item of order.items) {
            if (item.productType === ProductType.PLANT) {
              plantItems.push({
                orderItemId: item.id,
                orderId: order.id,
                productName: item.productName,
                orderDate: order.createdAt,
              });
            }
          }
        }
        setDeliveredOptions(plantItems);
        if (plantItems.length > 0) {
          setSelectedOrderItemId(plantItems[0].orderItemId);
        } else {
          setSourceMode('product');
        }
      } else {
        setDeliveredOptions([]);
        setSourceMode('product');
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tải nguồn cây',
        description: getApiErrorMessage(err),
      });
    } finally {
      setSourcesLoading(false);
    }
  };

  const handleOpenCreateModal = () => {
    setCreateOpen(true);
    void loadCreateSources();
  };

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const interval = Number.parseInt(createInterval, 10);
    if (Number.isNaN(interval) || interval < 1 || interval > 30) {
      showToast({
        type: 'error',
        title: 'Chu kỳ tưới không hợp lệ',
        description: 'Chu kỳ tưới nước phải từ 1 đến 30 ngày.',
      });
      return;
    }

    if (sourceMode === 'orderItem' && !selectedOrderItemId) {
      showToast({ type: 'error', title: 'Vui lòng chọn cây từ đơn hàng đã giao' });
      return;
    }
    if (sourceMode === 'product' && !selectedProductId) {
      showToast({ type: 'error', title: 'Vui lòng chọn cây từ danh mục' });
      return;
    }

    const tips = createCareTips
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    setCreating(true);
    try {
      await createCarePlan({
        ...(sourceMode === 'orderItem'
          ? { orderItemId: selectedOrderItemId }
          : { productId: selectedProductId }),
        ...(createNickname.trim() ? { nickname: createNickname.trim() } : {}),
        ...(createLightNote.trim() ? { lightNote: createLightNote.trim() } : {}),
        wateringIntervalDays: interval,
        ...(tips.length > 0 ? { careTips: tips } : {}),
      });
      showToast({ type: 'success', title: 'Đã thêm cây vào lịch chăm sóc' });
      setCreateOpen(false);
      setCreateNickname('');
      setCreateInterval('3');
      setCreateLightNote('');
      setCreateCareTips('');
      await loadCarePlans();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tạo lịch chăm sóc',
        description: getApiErrorMessage(err),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleQuickCheckIn = async (
    carePlanId: string,
    actionType: CareActionType,
    note?: string,
  ) => {
    setCheckingInId(carePlanId);
    try {
      await createCareLog(carePlanId, {
        actionType,
        ...(note?.trim() ? { note: note.trim() } : {}),
      });
      showToast({
        type: 'success',
        title: `Đã ghi nhận: ${CARE_ACTION_LABELS[actionType]}`,
      });
      await loadCarePlans();
      if (selectedDetail?.id === carePlanId) {
        const refreshed = await getCarePlanDetail(carePlanId);
        setSelectedDetail(refreshed);
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể ghi nhận chăm sóc',
        description: getApiErrorMessage(err),
      });
    } finally {
      setCheckingInId(null);
    }
  };

  const handleOpenEdit = (plan: CarePlan) => {
    setEditTarget(plan);
    setEditNickname(plan.nickname);
    setEditInterval(String(plan.wateringIntervalDays));
    setEditLightNote(plan.lightNote ?? '');
    setEditCareTips(plan.careTips.join('\n'));
    setEditIsActive(plan.isActive);
  };

  const handleEditSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editTarget) return;

    const interval = Number.parseInt(editInterval, 10);
    if (!editNickname.trim()) {
      showToast({ type: 'error', title: 'Biệt danh cây không được để trống' });
      return;
    }
    if (Number.isNaN(interval) || interval < 1 || interval > 30) {
      showToast({ type: 'error', title: 'Chu kỳ tưới phải từ 1 đến 30 ngày' });
      return;
    }

    const tips = editCareTips
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);

    setUpdating(true);
    try {
      await updateCarePlan(editTarget.id, {
        nickname: editNickname.trim(),
        wateringIntervalDays: interval,
        lightNote: editLightNote.trim() || null,
        careTips: tips,
        isActive: editIsActive,
      });
      showToast({ type: 'success', title: 'Đã cập nhật lịch chăm sóc' });
      const editedId = editTarget.id;
      setEditTarget(null);
      await loadCarePlans();
      if (selectedDetail?.id === editedId) {
        const refreshed = await getCarePlanDetail(editedId);
        setSelectedDetail(refreshed);
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể cập nhật',
        description: getApiErrorMessage(err),
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCarePlan(deleteTarget.id);
      showToast({ type: 'success', title: `Đã xóa "${deleteTarget.nickname}"` });
      setDeleteTarget(null);
      if (selectedDetail?.id === deleteTarget.id) {
        setSelectedDetail(null);
      }
      await loadCarePlans();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể xóa lịch chăm sóc',
        description: getApiErrorMessage(err),
      });
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenDetail = async (id: string) => {
    try {
      const detail = await getCarePlanDetail(id);
      setSelectedDetail(detail);
      setDetailNote('');
      setDetailAction(CareActionType.WATER);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể tải chi tiết cây',
        description: getApiErrorMessage(err),
      });
    }
  };

  const displayedPlans = activeTab === 'due' ? duePlans : allPlans;

  if (loading && displayedPlans.length === 0) {
    return <Spinner label="Đang tải lịch chăm sóc cây..." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            <Sprout className="h-7 w-7 text-forest-800" />
            Lịch chăm sóc cây (Care Plans)
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Theo dõi lịch tưới nước theo ngày GMT+7, check-in 1 chạm và quản lý vườn cây của bạn.
          </p>
        </div>

        <Button type="button" onClick={handleOpenCreateModal}>
          <Plus className="h-4 w-4" />
          Thêm cây mới
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Button
            variant={activeTab === 'due' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab('due');
              setPage(1);
            }}
          >
            Cần tưới hôm nay
          </Button>
          <Button
            variant={activeTab === 'all' ? 'primary' : 'outline'}
            size="sm"
            onClick={() => {
              setActiveTab('all');
              setPage(1);
            }}
          >
            Vườn cây của tôi
          </Button>
        </div>

        {activeTab === 'all' && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant={gardenStatusFilter === 'active' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setGardenStatusFilter('active');
                setPage(1);
              }}
            >
              Đang theo dõi
            </Button>
            <Button
              variant={gardenStatusFilter === 'paused' ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => {
                setGardenStatusFilter('paused');
                setPage(1);
              }}
            >
              Đã tạm dừng
            </Button>
          </div>
        )}
      </div>

      {displayedPlans.length === 0 ? (
        <EmptyState
          icon={<Sprout className="h-6 w-6" />}
          title={
            activeTab === 'due'
              ? 'Hôm nay không có cây nào cần tưới!'
              : gardenStatusFilter === 'paused'
                ? 'Không có cây nào đang tạm dừng'
                : 'Vườn cây của bạn đang trống'
          }
          description={
            activeTab === 'due'
              ? 'Tất cả cây trong vườn đều đã được tưới đúng hạn.'
              : gardenStatusFilter === 'paused'
                ? 'Các cây bạn tạm dừng theo dõi lịch tưới sẽ xuất hiện tại đây để bạn bật lại bất cứ lúc nào.'
                : 'Hãy thêm cây từ đơn hàng đã giao hoặc từ danh mục PlantShop để bắt đầu theo dõi.'
          }
          action={
            activeTab === 'all' && gardenStatusFilter === 'paused' ? (
              <Button
                variant="outline"
                onClick={() => {
                  setGardenStatusFilter('active');
                  setPage(1);
                }}
              >
                Xem cây đang theo dõi
              </Button>
            ) : (
              <Button variant="primary" onClick={handleOpenCreateModal}>
                <Plus className="h-4 w-4" />
                Thêm cây mới
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {displayedPlans.map((plan) => (
            <div
              key={plan.id}
              className="flex flex-col justify-between space-y-4 rounded-2xl border border-border-warm bg-white p-5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleOpenDetail(plan.id)}
                    className="text-left text-base font-semibold text-stone-900 hover:text-forest-800 hover:underline"
                  >
                    {plan.nickname}
                  </button>
                  {plan.isDue ? (
                    <Badge tone={plan.overdueDays > 0 ? 'red' : 'amber'}>
                      {plan.overdueDays > 0
                        ? `Quá hạn ${plan.overdueDays} ngày`
                        : 'Đến hạn hôm nay'}
                    </Badge>
                  ) : (
                    <Badge tone="green">Hạn: {plan.nextWateringDate}</Badge>
                  )}
                </div>

                <p className="text-xs text-stone-500">
                  Chu kỳ tưới: mỗi {plan.wateringIntervalDays} ngày
                  {!plan.isActive ? ' • Đã tạm dừng' : ''}
                </p>

                {plan.lightNote && (
                  <p className="text-xs text-stone-600">Ánh sáng: {plan.lightNote}</p>
                )}

                {plan.lastWateredAt && (
                  <p className="text-xs text-stone-400">
                    Tưới lần cuối: {formatDateTime(plan.lastWateredAt)}
                  </p>
                )}
              </div>

              <div className="space-y-2 border-t border-border-warm pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    loading={checkingInId === plan.id}
                    onClick={() => void handleQuickCheckIn(plan.id, CareActionType.WATER)}
                  >
                    <Droplets className="h-3.5 w-3.5" />
                    Tưới ngay
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={checkingInId === plan.id}
                    onClick={() => void handleQuickCheckIn(plan.id, CareActionType.FERTILIZE)}
                    title="Bón phân"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Bón phân
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={checkingInId === plan.id}
                    onClick={() => void handleQuickCheckIn(plan.id, CareActionType.MIST)}
                    title="Phun sương"
                  >
                    <Leaf className="h-3.5 w-3.5" />
                    Phun sương
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={checkingInId === plan.id}
                    onClick={() => void handleQuickCheckIn(plan.id, CareActionType.PRUNE)}
                    title="Tỉa cành"
                  >
                    <Scissors className="h-3.5 w-3.5" />
                  </Button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => void handleOpenDetail(plan.id)}
                    className="text-xs font-medium text-forest-800 hover:underline"
                  >
                    Chi tiết & Nhật ký
                  </button>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="ghost" onClick={() => handleOpenEdit(plan)}>
                      <Pencil className="h-3.5 w-3.5" />
                      Sửa
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(plan)}>
                      <Trash2 className="h-3.5 w-3.5 text-red-600" />
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {meta && meta.totalPages > 1 && (
        <Pagination meta={meta} onPageChange={(nextPage) => setPage(nextPage)} />
      )}

      {/* Detail & Care Logs Modal */}
      <Modal
        open={selectedDetail !== null}
        onClose={() => setSelectedDetail(null)}
        title={selectedDetail ? selectedDetail.nickname : ''}
        subtitle={
          selectedDetail
            ? `Chu kỳ tưới mỗi ${selectedDetail.wateringIntervalDays} ngày • Hạn kế tiếp: ${selectedDetail.nextWateringDate}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedDetail && (
          <div className="space-y-5">
            {selectedDetail.careTips.length > 0 && (
              <div className="rounded-xl border border-border-warm bg-sage-100/40 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-forest-900">
                  Mẹo chăm sóc
                </h3>
                <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-stone-700">
                  {selectedDetail.careTips.map((tip, idx) => (
                    <li key={idx}>{tip}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="rounded-xl border border-border-warm p-4 space-y-3">
              <h3 className="text-sm font-semibold text-stone-900">Ghi nhật ký chăm sóc</h3>
              <div className="flex flex-wrap gap-2">
                {Object.values(CareActionType).map((act) => (
                  <Button
                    key={act}
                    type="button"
                    size="sm"
                    variant={detailAction === act ? 'primary' : 'outline'}
                    onClick={() => setDetailAction(act)}
                  >
                    {CARE_ACTION_LABELS[act]}
                  </Button>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={detailNote}
                  onChange={(e) => setDetailNote(e.target.value)}
                  placeholder="Ghi chú thêm (tùy chọn)..."
                  className="h-9 flex-1 rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                />
                <Button
                  type="button"
                  size="sm"
                  loading={checkingInId === selectedDetail.id}
                  onClick={() =>
                    void handleQuickCheckIn(selectedDetail.id, detailAction, detailNote).then(() =>
                      setDetailNote(''),
                    )
                  }
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  Lưu
                </Button>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-stone-900">
                Lịch sử chăm sóc ({selectedDetail.logs.length})
              </h3>
              {selectedDetail.logs.length === 0 ? (
                <p className="mt-2 text-xs text-stone-500">Chưa có nhật ký chăm sóc nào.</p>
              ) : (
                <div className="mt-2 max-h-60 space-y-2 overflow-y-auto pr-1">
                  {selectedDetail.logs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-border-warm bg-stone-50 p-3 text-xs"
                    >
                      <div>
                        <span className="inline-flex items-center gap-1 font-semibold text-forest-900">
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          {CARE_ACTION_LABELS[log.actionType]}
                        </span>
                        {log.note && <p className="mt-1 text-stone-600">{log.note}</p>}
                      </div>
                      <span className="shrink-0 text-stone-400">
                        {formatDateTime(log.performedAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create Care Plan Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Thêm cây vào lịch chăm sóc"
        subtitle="Chọn cây từ đơn hàng đã giao hoặc từ danh mục sản phẩm PlantShop."
        maxWidthClass="max-w-lg"
      >
        {sourcesLoading ? (
          <Spinner label="Đang tải danh sách cây..." />
        ) : (
          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={sourceMode === 'orderItem' ? 'primary' : 'outline'}
                onClick={() => setSourceMode('orderItem')}
              >
                Từ đơn DELIVERED ({deliveredOptions.length})
              </Button>
              <Button
                type="button"
                size="sm"
                variant={sourceMode === 'product' ? 'primary' : 'outline'}
                onClick={() => setSourceMode('product')}
              >
                Từ danh mục cây ({plantProducts.length})
              </Button>
            </div>

            {sourceMode === 'orderItem' ? (
              deliveredOptions.length === 0 ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Bạn chưa có đơn hàng đã giao (DELIVERED) chứa cây cảnh. Hãy chọn tab &ldquo;Từ danh mục cây&rdquo;.
                </p>
              ) : (
                <div>
                  <label htmlFor="care-order-item" className="block text-xs font-medium text-stone-700">
                    Chọn cây đã mua
                  </label>
                  <select
                    id="care-order-item"
                    value={selectedOrderItemId}
                    onChange={(e) => setSelectedOrderItemId(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                  >
                    {deliveredOptions.map((opt) => (
                      <option key={opt.orderItemId} value={opt.orderItemId}>
                        {opt.productName} ({formatDateTime(opt.orderDate)})
                      </option>
                    ))}
                  </select>
                </div>
              )
            ) : (
              <div>
                <label htmlFor="care-product" className="block text-xs font-medium text-stone-700">
                  Chọn giống cây trong catalog
                </label>
                <select
                  id="care-product"
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                >
                  {plantProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="care-nickname" className="block text-xs font-medium text-stone-700">
                  Biệt danh (tùy chọn)
                </label>
                <input
                  id="care-nickname"
                  type="text"
                  value={createNickname}
                  onChange={(e) => setCreateNickname(e.target.value)}
                  placeholder="VD: Monstera góc bàn"
                  className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="care-interval" className="block text-xs font-medium text-stone-700">
                  Chu kỳ tưới (1–30 ngày)
                </label>
                <input
                  id="care-interval"
                  type="number"
                  min={1}
                  max={30}
                  value={createInterval}
                  onChange={(e) => setCreateInterval(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="care-light" className="block text-xs font-medium text-stone-700">
                Vị trí / Ánh sáng (tùy chọn)
              </label>
              <input
                id="care-light"
                type="text"
                value={createLightNote}
                onChange={(e) => setCreateLightNote(e.target.value)}
                placeholder="VD: Cạnh cửa sổ hướng Đông"
                className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="care-tips" className="block text-xs font-medium text-stone-700">
                Ghi chú chăm sóc (mỗi dòng 1 ý, tùy chọn)
              </label>
              <textarea
                id="care-tips"
                rows={3}
                value={createCareTips}
                onChange={(e) => setCreateCareTips(e.target.value)}
                placeholder="Lau lá mỗi tuần&#10;Không tưới đọng nước"
                className="mt-1 w-full rounded-xl border border-border-warm p-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Hủy
              </Button>
              <Button type="submit" loading={creating}>
                Thêm cây
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Edit Care Plan Modal */}
      <Modal
        open={editTarget !== null}
        onClose={() => setEditTarget(null)}
        title="Chỉnh sửa lịch chăm sóc"
        subtitle={editTarget?.nickname}
      >
        <form onSubmit={handleEditSubmit} className="space-y-4">
          <div>
            <label htmlFor="edit-nickname" className="block text-xs font-medium text-stone-700">
              Biệt danh cây
            </label>
            <input
              id="edit-nickname"
              type="text"
              value={editNickname}
              onChange={(e) => setEditNickname(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-interval" className="block text-xs font-medium text-stone-700">
              Chu kỳ tưới (1–30 ngày)
            </label>
            <input
              id="edit-interval"
              type="number"
              min={1}
              max={30}
              value={editInterval}
              onChange={(e) => setEditInterval(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-light" className="block text-xs font-medium text-stone-700">
              Vị trí / Ánh sáng
            </label>
            <input
              id="edit-light"
              type="text"
              value={editLightNote}
              onChange={(e) => setEditLightNote(e.target.value)}
              className="mt-1 h-10 w-full rounded-xl border border-border-warm px-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-tips" className="block text-xs font-medium text-stone-700">
              Ghi chú chăm sóc (mỗi dòng 1 ý)
            </label>
            <textarea
              id="edit-tips"
              rows={3}
              value={editCareTips}
              onChange={(e) => setEditCareTips(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border-warm p-3 text-sm text-stone-900 focus:border-forest-700 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-700">
            <input
              type="checkbox"
              checked={editIsActive}
              onChange={(e) => setEditIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-stone-300 text-forest-800 focus:ring-forest-700"
            />
            Đang theo dõi lịch tưới
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEditTarget(null)}>
              Hủy
            </Button>
            <Button type="submit" loading={updating}>
              Lưu thay đổi
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Xóa lịch chăm sóc cây"
        subtitle={deleteTarget?.nickname}
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Hủy
            </Button>
            <Button
              variant="primary"
              loading={deleting}
              onClick={() => void handleConfirmDelete()}
            >
              Xác nhận xóa
            </Button>
          </>
        }
      >
        <p className="text-sm text-stone-600">
          Bạn có chắc chắn muốn xóa lịch chăm sóc của <strong>{deleteTarget?.nickname}</strong>? Toàn bộ lịch sử check-in của cây này cũng sẽ bị xóa.
        </p>
      </Modal>
    </div>
  );
}
