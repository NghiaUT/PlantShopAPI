import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BellRing,
  CheckCircle2,
  Droplets,
  Heart,
  Leaf,
  Minus,
  Plus,
  ShoppingCart,
  Sparkles,
  Star,
  Sun,
} from 'lucide-react';
import { getProductDetail, getProductReviews } from '../../api/catalog';
import { ProductCard } from '../../components/product/ProductCard';
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  ProductTypeBadge,
  Spinner,
} from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { apiDelete, apiGetPaginated, apiPost, resolveImageUrl } from '../../lib/api-client';
import {
  CARE_LEVEL_LABELS,
  LIGHT_LABELS,
  PRODUCT_SIZE_LABELS,
  REVIEW_TAG_LABELS,
  SOIL_TYPE_LABELS,
  formatDateTime,
  formatVnd,
  getApiErrorMessage,
} from '../../lib/format';
import type {
  PaginationMeta,
  PublicProductDetail,
  PublicReviewItem,
  WishlistItem,
} from '../../types/api';

export function ProductDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { isCustomer } = useAuth();
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState<PublicProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedImages, setFailedImages] = useState<Set<string>>(new Set());
  const [quantity, setQuantity] = useState(1);

  const [isWishlisted, setIsWishlisted] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);

  // Reviews state
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [reviewMeta, setReviewMeta] = useState<PaginationMeta | null>(null);
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewsLoading, setReviewsLoading] = useState(false);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setError(null);
    setActiveImageIdx(0);
    setFailedImages(new Set());
    setQuantity(1);
    setReviewPage(1);

    getProductDetail(id)
      .then((data) => {
        if (!active) return;
        setProduct(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(getApiErrorMessage(err, 'Không tìm thấy thông tin sản phẩm'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setReviewsLoading(true);

    getProductReviews(id, reviewPage, 5)
      .then((res) => {
        if (!active) return;
        setReviews(res.items);
        setReviewMeta(res.meta);
      })
      .catch(() => {
        if (!active) return;
        setReviews([]);
        setReviewMeta(null);
      })
      .finally(() => {
        if (active) setReviewsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id, reviewPage]);

  useEffect(() => {
    if (!id || !isCustomer) {
      setIsWishlisted(false);
      return;
    }
    let active = true;
    apiGetPaginated<WishlistItem>('/api/v1/wishlists?page=1&limit=50')
      .then((res) => {
        if (!active) return;
        setIsWishlisted(res.items.some((item) => item.productId === id));
      })
      .catch(() => {
        // Bỏ qua nếu không tải được wishlist
      });
    return () => {
      active = false;
    };
  }, [id, isCustomer]);

  const sortedImages = useMemo(() => {
    if (!product?.images) return [];
    return [...product.images].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [product]);

  const handleToggleWishlist = useCallback(async () => {
    if (!id || !isCustomer) return;
    setWishlistBusy(true);
    try {
      if (isWishlisted) {
        await apiDelete(`/api/v1/wishlists/${id}`);
        setIsWishlisted(false);
        showToast({ type: 'info', title: 'Đã xóa khỏi danh sách yêu thích' });
      } else {
        await apiPost(`/api/v1/wishlists/${id}`);
        setIsWishlisted(true);
        showToast({ type: 'success', title: 'Đã thêm vào danh sách yêu thích' });
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể cập nhật yêu thích',
        description: getApiErrorMessage(err),
      });
    } finally {
      setWishlistBusy(false);
    }
  }, [id, isCustomer, isWishlisted, showToast]);

  if (loading) {
    return <Spinner label="Đang tải thông tin sản phẩm..." />;
  }

  if (error || !product) {
    return (
      <div className="space-y-4">
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại cửa hàng
        </Link>
        <EmptyState
          icon={<Leaf className="h-6 w-6" />}
          title="Không thể tải sản phẩm"
          description={error ?? 'Sản phẩm không tồn tại hoặc đã ngừng kinh doanh.'}
        />
      </div>
    );
  }

  const maxQuantity = Math.min(99, product.stock);
  const isOutOfStock = product.stock === 0;
  const activeImage = sortedImages[activeImageIdx];
  const activeImageUrl = activeImage ? resolveImageUrl(activeImage.url) : null;
  const thumbnailUrl = sortedImages[0]?.url ?? null;

  const careSpecs: Array<{ label: string; value: string }> = [];
  if (product.size !== null) {
    careSpecs.push({ label: 'Kích thước', value: PRODUCT_SIZE_LABELS[product.size] });
  }
  if (product.lightRequirement !== null) {
    careSpecs.push({ label: 'Ánh sáng', value: LIGHT_LABELS[product.lightRequirement] });
  }
  if (product.careLevel !== null) {
    careSpecs.push({ label: 'Mức độ chăm sóc', value: CARE_LEVEL_LABELS[product.careLevel] });
  }
  if (product.wateringIntervalDays !== null) {
    careSpecs.push({
      label: 'Chu kỳ tưới nước',
      value: `${product.wateringIntervalDays} ngày/lần`,
    });
  }
  if (product.soilType !== null) {
    careSpecs.push({ label: 'Loại đất phù hợp', value: SOIL_TYPE_LABELS[product.soilType] });
  }
  if (product.isPetFriendly !== null) {
    careSpecs.push({
      label: 'An toàn thú cưng',
      value: product.isPetFriendly ? 'An toàn cho chó & mèo' : 'Không phù hợp thú cưng',
    });
  }

  const hasRecommendedPots = product.recommendedAccessories.pots.length > 0;
  const hasRecommendedSoils = product.recommendedAccessories.soils.length > 0;

  return (
    <div className="space-y-10 pb-10">
      <div>
        <Link
          to="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách sản phẩm
        </Link>
      </div>

      {/* Phần chính: Gallery + Thông tin mua hàng */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Gallery */}
        <div className="space-y-3 lg:col-span-6">
          <div className="aspect-[4/3] overflow-hidden rounded-2xl border border-border-warm bg-sage-100">
            {activeImageUrl && !failedImages.has(activeImageUrl) ? (
              <img
                src={activeImageUrl}
                alt={product.name}
                onError={() =>
                  setFailedImages((prev) => new Set(prev).add(activeImageUrl))
                }
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-forest-700/60">
                <Leaf className="h-16 w-16" />
              </div>
            )}
          </div>

          {sortedImages.length > 1 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {sortedImages.map((img, idx) => {
                const thumbUrl = resolveImageUrl(img.url);
                const isActive = idx === activeImageIdx;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border-2 bg-sage-100 transition-all ${
                      isActive
                        ? 'border-forest-800 ring-2 ring-forest-600/25'
                        : 'border-border-warm opacity-75 hover:opacity-100'
                    }`}
                  >
                    {thumbUrl && !failedImages.has(thumbUrl) ? (
                      <img
                        src={thumbUrl}
                        alt={`${product.name} - ảnh ${idx + 1}`}
                        onError={() =>
                          setFailedImages((prev) => new Set(prev).add(thumbUrl))
                        }
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-forest-700/50">
                        <Leaf className="h-5 w-5" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Thông tin sản phẩm */}
        <div className="flex flex-col space-y-5 lg:col-span-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <ProductTypeBadge type={product.productType} />
              {isOutOfStock ? (
                <Badge tone="red">Hết hàng</Badge>
              ) : (
                <Badge tone="green">Còn {product.stock} sản phẩm</Badge>
              )}
            </div>

            <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">{product.name}</h1>

            {product.scientificName && (
              <p className="text-sm italic text-stone-500">{product.scientificName}</p>
            )}

            <div className="flex items-center gap-2 pt-1 text-sm text-stone-600">
              <div className="flex items-center gap-1">
                <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                <span className="font-semibold text-stone-900">
                  {product.avgRating.toFixed(1)}
                </span>
              </div>
              <span className="text-stone-300">•</span>
              <span>{product.ratingCount} đánh giá</span>
            </div>
          </div>

          <div className="text-3xl font-bold text-forest-900">{formatVnd(product.price)}</div>

          <p className="whitespace-pre-line text-sm leading-relaxed text-stone-700">
            {product.description}
          </p>

          {/* Bộ chọn số lượng & CTA */}
          <div className="space-y-3 rounded-2xl border border-border-warm bg-white p-4">
            <div className="flex flex-wrap items-center gap-3">
              {!isOutOfStock && (
                <div className="flex items-center rounded-xl border border-border-warm bg-canvas">
                  <button
                    type="button"
                    aria-label="Giảm số lượng"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="flex h-10 w-10 items-center justify-center text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={maxQuantity}
                    value={quantity}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      setQuantity(Math.max(1, Math.min(maxQuantity, Math.floor(val))));
                    }}
                    aria-label="Số lượng"
                    className="h-10 w-14 bg-transparent text-center text-sm font-semibold text-stone-900 focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Tăng số lượng"
                    disabled={quantity >= maxQuantity}
                    onClick={() => setQuantity((q) => Math.min(maxQuantity, q + 1))}
                    className="flex h-10 w-10 items-center justify-center text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}

              <Button
                size="lg"
                variant="primary"
                disabled={isOutOfStock}
                className="flex-1"
                onClick={() =>
                  addItem(
                    {
                      id: product.id,
                      name: product.name,
                      price: product.price,
                      productType: product.productType,
                      size: product.size,
                      thumbnailUrl,
                      stock: product.stock,
                    },
                    quantity,
                  )
                }
              >
                <ShoppingCart className="h-4 w-4" />
                {isOutOfStock ? 'Sản phẩm đang hết hàng' : 'Thêm vào giỏ hàng'}
              </Button>

              {isCustomer && (
                <Button
                  size="lg"
                  variant={isWishlisted ? 'secondary' : 'outline'}
                  loading={wishlistBusy}
                  onClick={handleToggleWishlist}
                >
                  <Heart
                    className={`h-4 w-4 ${isWishlisted ? 'fill-red-500 text-red-500' : ''}`}
                  />
                  {isWishlisted ? 'Đã yêu thích' : 'Yêu thích'}
                </Button>
              )}
            </div>

            {isOutOfStock && (
              <div className="flex items-start gap-2 rounded-xl bg-sage-100/80 px-3.5 py-2.5 text-xs text-forest-900">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
                <span>
                  {isCustomer
                    ? 'Hãy lưu sản phẩm vào danh sách Yêu thích để nhận thông báo ngay khi vườn ươm nhập hàng trở lại.'
                    : 'Đăng nhập tài khoản khách hàng và lưu vào Yêu thích để nhận thông báo khi có hàng lại.'}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Thông số chăm sóc & Cảnh báo độc tính & Mẹo chăm sóc */}
      {(careSpecs.length > 0 || product.toxicityNote || (product.careTips && product.careTips.length > 0)) && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {careSpecs.length > 0 && (
            <div className="rounded-2xl border border-border-warm bg-white p-5 lg:col-span-6">
              <div className="mb-4 flex items-center gap-2">
                <Sun className="h-5 w-5 text-forest-700" />
                <h2 className="text-lg font-bold text-stone-900">Thông số chăm sóc</h2>
              </div>
              <dl className="divide-y divide-border-warm/70">
                {careSpecs.map((spec) => (
                  <div key={spec.label} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <dt className="text-stone-500">{spec.label}</dt>
                    <dd className="text-right font-medium text-stone-900">{spec.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className="space-y-4 lg:col-span-6">
            {product.toxicityNote && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <h3 className="text-sm font-bold text-amber-900">Lưu ý an toàn & độc tính</h3>
                    <p className="mt-1 text-sm leading-relaxed text-amber-800">
                      {product.toxicityNote}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {product.careTips && product.careTips.length > 0 && (
              <div className="rounded-2xl border border-border-warm bg-white p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Droplets className="h-5 w-5 text-forest-700" />
                  <h2 className="text-lg font-bold text-stone-900">Mẹo chăm sóc</h2>
                </div>
                <ul className="space-y-2">
                  {product.careTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm text-stone-700">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-forest-600" />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Phụ kiện gợi ý đi kèm (US-12) */}
      {(hasRecommendedPots || hasRecommendedSoils) && (
        <section className="space-y-6 rounded-2xl border border-border-warm bg-white p-6">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-forest-700" />
            <div>
              <h2 className="text-xl font-bold text-stone-900">Phụ kiện gợi ý đi kèm</h2>
              <p className="text-sm text-stone-500">
                Chọn thêm chậu và giá thể tương thích kích thước để cây phát triển tốt nhất
              </p>
            </div>
          </div>

          {hasRecommendedPots && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-stone-800">Chậu phù hợp</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {product.recommendedAccessories.pots.map((pot) => (
                  <ProductCard key={pot.id} product={pot} />
                ))}
              </div>
            </div>
          )}

          {hasRecommendedSoils && (
            <div className="space-y-3">
              <h3 className="text-base font-semibold text-stone-800">Đất & Phân bón phù hợp</h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {product.recommendedAccessories.soils.map((soil) => (
                  <ProductCard key={soil.id} product={soil} />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Đánh giá từ khách hàng */}
      <section className="space-y-5 rounded-2xl border border-border-warm bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-stone-900">Đánh giá từ khách hàng</h2>
            <p className="text-sm text-stone-500">
              Trung bình {product.avgRating.toFixed(1)}/5 sao từ {product.ratingCount} lượt đánh giá
            </p>
          </div>
        </div>

        {reviewsLoading ? (
          <Spinner label="Đang tải đánh giá..." />
        ) : reviews.length === 0 ? (
          <EmptyState
            icon={<Star className="h-6 w-6" />}
            title="Chưa có đánh giá nào"
            description="Hãy trở thành người đầu tiên chia sẻ trải nghiệm sau khi nhận sản phẩm này."
          />
        ) : (
          <div className="divide-y divide-border-warm">
            {reviews.map((review) => (
              <article key={review.id} className="space-y-2.5 py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-stone-900">
                      {review.author.fullName}
                    </span>
                    <div className="flex items-center gap-0.5" aria-label={`${review.rating} sao`}>
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-3.5 w-3.5 ${
                            idx < review.rating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-stone-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  <span className="text-xs text-stone-400">
                    {formatDateTime(review.createdAt)}
                  </span>
                </div>

                {review.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {review.tags.map((tag) => (
                      <Badge key={tag} tone="green">
                        {REVIEW_TAG_LABELS[tag]}
                      </Badge>
                    ))}
                  </div>
                )}

                {review.comment && (
                  <p className="text-sm leading-relaxed text-stone-700">{review.comment}</p>
                )}
              </article>
            ))}
          </div>
        )}

        <Pagination meta={reviewMeta} onPageChange={(page) => setReviewPage(page)} />
      </section>
    </div>
  );
}
