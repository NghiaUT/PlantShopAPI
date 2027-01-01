import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Leaf, ShoppingCart, Trash2 } from 'lucide-react';
import { getWishlists, removeWishlist } from '../../api/engagement';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { resolveImageUrl } from '../../lib/api-client';
import { formatVnd, getApiErrorMessage } from '../../lib/format';
import type { PaginationMeta, WishlistItem } from '../../types/api';
import {
  Badge,
  Button,
  EmptyState,
  Pagination,
  ProductTypeBadge,
  Spinner,
} from '../../components/ui';

export function WishlistPage() {
  const { addItem } = useCart();
  const { showToast } = useToast();

  const [page, setPage] = useState(1);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const loadWishlists = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getWishlists(page, 12);
      setItems(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Không thể tải danh sách yêu thích.'));
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    void loadWishlists();
  }, [loadWishlists]);

  const handleRemove = async (productId: string) => {
    setRemovingId(productId);
    try {
      await removeWishlist(productId);
      showToast({
        type: 'info',
        title: 'Đã xóa khỏi danh sách yêu thích',
      });
      if (items.length === 1 && page > 1) {
        setPage((prev) => Math.max(1, prev - 1));
      } else {
        await loadWishlists();
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Không thể xóa sản phẩm',
        description: getApiErrorMessage(err),
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
          Sản phẩm yêu thích
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          Lưu lại những chậu cây bạn quan tâm. Hệ thống sẽ tự động báo tin khi cây hết hàng được
          nhập lại.
        </p>
      </div>

      {loading ? (
        <Spinner label="Đang tải danh sách yêu thích..." />
      ) : error ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
          <p className="text-sm text-red-700">{error}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void loadWishlists()}>
            Thử lại
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-6 w-6" />}
          title="Danh sách yêu thích đang trống"
          description="Nhấn biểu tượng trái tim trên các sản phẩm để lưu vào đây và nhận thông báo khi có hàng trở lại."
          action={
            <Link to="/products">
              <Button variant="primary">Khám phá sản phẩm</Button>
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const imageUrl = resolveImageUrl(item.product.thumbnailUrl);
              const isRemoving = removingId === item.productId;

              if (!item.isAvailable) {
                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-border-warm bg-white p-4 opacity-70 shadow-sm"
                  >
                    <div>
                      <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border-warm bg-stone-100">
                        {imageUrl ? (
                          <img
                            src={imageUrl}
                            alt={item.product.name}
                            className="h-full w-full object-cover grayscale"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-stone-400">
                            <Leaf className="h-8 w-8" />
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <Badge tone="red">Ngừng kinh doanh / Tạm ẩn</Badge>
                      </div>

                      <h3 className="mt-2 line-clamp-2 text-base font-semibold text-stone-700">
                        {item.product.name}
                      </h3>
                    </div>

                    <div className="mt-4 pt-3 border-t border-border-warm">
                      <Button
                        variant="outline"
                        size="sm"
                        loading={isRemoving}
                        onClick={() => void handleRemove(item.productId)}
                        className="w-full"
                      >
                        <Trash2 className="h-4 w-4" />
                        Xóa khỏi yêu thích
                      </Button>
                    </div>
                  </div>
                );
              }

              const outOfStock = item.product.stock <= 0;

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between rounded-2xl border border-border-warm bg-white p-4 shadow-sm transition-shadow hover:shadow-md"
                >
                  <div>
                    <Link
                      to={`/products/${item.productId}`}
                      className="block aspect-[4/3] overflow-hidden rounded-xl border border-border-warm bg-sage-100/50"
                    >
                      {imageUrl ? (
                        <img
                          src={imageUrl}
                          alt={item.product.name}
                          className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-forest-700/50">
                          <Leaf className="h-8 w-8" />
                        </div>
                      )}
                    </Link>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ProductTypeBadge type={item.product.productType} />
                      {outOfStock && (
                        <Badge tone="amber">Hết hàng — Sẽ báo khi nhập lại</Badge>
                      )}
                    </div>

                    <Link
                      to={`/products/${item.productId}`}
                      className="mt-2 block line-clamp-2 text-base font-semibold text-stone-900 hover:text-forest-800"
                    >
                      {item.product.name}
                    </Link>

                    <p className="mt-1 text-lg font-bold text-forest-900">
                      {formatVnd(item.product.price)}
                    </p>
                  </div>

                  <div className="mt-4 flex items-center gap-2 border-t border-border-warm pt-3">
                    {!outOfStock && (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => addItem(item.product, 1)}
                        className="flex-1"
                      >
                        <ShoppingCart className="h-4 w-4" />
                        Thêm vào giỏ
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      loading={isRemoving}
                      onClick={() => void handleRemove(item.productId)}
                      className={outOfStock ? 'w-full' : ''}
                    >
                      <Trash2 className="h-4 w-4" />
                      Xóa
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <Pagination meta={meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}
