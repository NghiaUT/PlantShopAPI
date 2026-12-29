import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Copy, Eye, EyeOff, MessageSquareMore, Star } from 'lucide-react';
import { getAdminReviews, updateAdminReviewStatus } from '../../api/admin';
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  ReviewStatusBadge,
  Spinner,
} from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import {
  REVIEW_STATUS_LABELS,
  REVIEW_TAG_LABELS,
  formatDateTime,
  getApiErrorMessage,
} from '../../lib/format';
import {
  ReviewStatus,
  type AdminReviewListItem,
  type PaginationMeta,
} from '../../types/api';

export function AdminReviewsPage() {
  const { showToast } = useToast();

  const [reviews, setReviews] = useState<AdminReviewListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [status, setStatus] = useState<ReviewStatus | ''>('');
  const [productIdInput, setProductIdInput] = useState('');
  const [productId, setProductId] = useState('');
  const [page, setPage] = useState(1);

  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const fetchReviews = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getAdminReviews({
        status,
        productId: productId.trim() || undefined,
        page,
        limit: 12,
      });
      setReviews(res.items);
      setMeta(res.meta);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Không thể tải danh sách đánh giá.'));
    } finally {
      setLoading(false);
    }
  }, [status, productId, page]);

  useEffect(() => {
    void fetchReviews();
  }, [fetchReviews]);

  const handleFilterSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPage(1);
    setProductId(productIdInput.trim());
  };

  const handleResetFilters = () => {
    setStatus('');
    setProductIdInput('');
    setProductId('');
    setPage(1);
  };

  const handleCopyProductId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      showToast({
        type: 'info',
        title: 'Đã sao chép UUID sản phẩm',
        description: id,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Không thể sao chép',
        description: 'Trình duyệt không hỗ trợ sao chép tự động.',
      });
    }
  };

  const handleToggleStatus = async (review: AdminReviewListItem) => {
    const nextStatus =
      review.status === ReviewStatus.VISIBLE ? ReviewStatus.HIDDEN : ReviewStatus.VISIBLE;
    setUpdatingId(review.id);
    try {
      await updateAdminReviewStatus(review.id, nextStatus);
      showToast({
        type: 'success',
        title: 'Đã cập nhật trạng thái đánh giá',
        description:
          nextStatus === ReviewStatus.HIDDEN
            ? 'Đánh giá đã được ẩn khỏi trang sản phẩm.'
            : 'Đánh giá đã được hiển thị trở lại.',
      });
      await fetchReviews();
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Cập nhật thất bại',
        description: getApiErrorMessage(err, 'Không thể thay đổi trạng thái đánh giá.'),
      });
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-forest-900">Kiểm duyệt đánh giá</h1>
        <p className="mt-1 text-sm text-stone-600">
          Theo dõi phản hồi của khách hàng và ẩn/hiện các đánh giá vi phạm quy định.
        </p>
      </div>

      {/* Bộ lọc */}
      <div className="rounded-2xl border border-border-warm bg-white p-4">
        <form
          onSubmit={handleFilterSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-3"
        >
          <select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as ReviewStatus | '');
              setPage(1);
            }}
            aria-label="Lọc theo trạng thái đánh giá"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả trạng thái</option>
            {Object.values(ReviewStatus).map((st) => (
              <option key={st} value={st}>
                {REVIEW_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <div className="flex gap-2 sm:col-span-2">
            <input
              type="text"
              value={productIdInput}
              onChange={(e) => setProductIdInput(e.target.value)}
              placeholder="Lọc theo Product UUID (tùy chọn)..."
              className="min-w-0 flex-1 rounded-xl border border-border-warm bg-white px-3.5 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none"
            />
            <Button type="submit" variant="secondary">
              Lọc
            </Button>
          </div>
        </form>

        {(status || productId) && (
          <div className="mt-3 flex items-center justify-between border-t border-border-warm pt-2.5 text-xs text-stone-500">
            <span>Đang lọc danh sách đánh giá</span>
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
          <Button variant="outline" size="sm" onClick={() => void fetchReviews()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border-warm bg-white">
          <Spinner label="Đang tải danh sách đánh giá..." />
        </div>
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={<MessageSquareMore className="h-6 w-6" />}
          title="Chưa có đánh giá nào"
          description="Không tìm thấy đánh giá nào phù hợp với bộ lọc hiện tại."
        />
      ) : (
        <div className="rounded-2xl border border-border-warm bg-white p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border-warm text-left text-sm">
              <thead className="bg-stone-50/80 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Đánh giá</th>
                  <th className="px-4 py-3">Tác giả &amp; Sản phẩm</th>
                  <th className="px-4 py-3">Nội dung &amp; Thẻ</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {reviews.map((review) => {
                  const isVisible = review.status === ReviewStatus.VISIBLE;
                  return (
                    <tr key={review.id} className="align-top transition-colors hover:bg-stone-50/60">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 border border-amber-200">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span>{review.rating}/5</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-stone-900">{review.author.fullName}</p>
                        <div className="mt-1 flex items-center gap-1.5">
                          <code className="rounded bg-stone-100 px-1.5 py-0.5 text-[11px] text-stone-600">
                            {review.productId.slice(0, 8)}...
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyProductId(review.productId)}
                            title="Sao chép Product UUID"
                            aria-label="Sao chép Product UUID"
                            className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                          >
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 max-w-sm">
                        {review.tags.length > 0 && (
                          <div className="mb-1.5 flex flex-wrap gap-1">
                            {review.tags.map((tag) => (
                              <Badge key={tag} tone="green" className="text-[11px]">
                                {REVIEW_TAG_LABELS[tag]}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {review.comment ? (
                          <p className="text-sm leading-relaxed text-stone-700">{review.comment}</p>
                        ) : (
                          <p className="text-xs italic text-stone-400">Không có bình luận</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <ReviewStatusBadge status={review.status} />
                      </td>
                      <td className="px-4 py-3.5 text-xs text-stone-600 whitespace-nowrap">
                        {formatDateTime(review.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <Button
                          variant={isVisible ? 'outline' : 'secondary'}
                          size="sm"
                          loading={updatingId === review.id}
                          onClick={() => void handleToggleStatus(review)}
                        >
                          {isVisible ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5" />
                              Ẩn đánh giá
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5" />
                              Hiển thị lại
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <Pagination meta={meta} onPageChange={(nextPage) => setPage(nextPage)} />
        </div>
      )}
    </div>
  );
}
