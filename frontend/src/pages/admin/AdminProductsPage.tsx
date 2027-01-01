import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Package, Pencil, Plus, Search, Star, Warehouse } from 'lucide-react';
import { adjustProductStock, getAdminCategories, getAdminProducts } from '../../api/admin';
import {
  Badge,
  Button,
  EmptyState,
  Modal,
  Pagination,
  ProductTypeBadge,
  Spinner,
} from '../../components/ui';
import { useToast } from '../../context/ToastContext';
import { resolveImageUrl } from '../../lib/api-client';
import { PRODUCT_TYPE_LABELS, formatVnd, getApiErrorMessage } from '../../lib/format';
import {
  ERROR_CODES,
  ProductType,
  type AdminProductListItem,
  type Category,
  type PaginationMeta,
} from '../../types/api';
import { AdminProductFormModal } from './AdminProductFormModal';
import { ApiError } from '../../lib/api-client';

const QUICK_DELTAS = [10, 5, 1, -1] as const;

export function AdminProductsPage() {
  const { showToast } = useToast();

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<AdminProductListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Filters
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [productType, setProductType] = useState<ProductType | ''>('');
  const [isActive, setIsActive] = useState<'' | 'true' | 'false'>('');
  const [page, setPage] = useState(1);

  // Create/Edit Product Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);

  // Stock Adjustment Modal
  const [stockTarget, setStockTarget] = useState<AdminProductListItem | null>(null);
  const [deltaInput, setDeltaInput] = useState('10');
  const [stockError, setStockError] = useState<string | null>(null);
  const [adjustingStock, setAdjustingStock] = useState(false);

  const fetchCategories = useCallback(async () => {
    try {
      const data = await getAdminCategories();
      setCategories(data);
    } catch {
      // Categories filter stays optional if failed
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await getAdminProducts({
        q,
        categoryId,
        productType,
        isActive,
        page,
        limit: 12,
      });
      setProducts(res.items);
      setMeta(res.meta);
    } catch (err) {
      setLoadError(getApiErrorMessage(err, 'Không thể tải danh sách sản phẩm.'));
    } finally {
      setLoading(false);
    }
  }, [q, categoryId, productType, isActive, page]);

  useEffect(() => {
    void fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  const handleSearchSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPage(1);
    setQ(searchInput.trim());
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setQ('');
    setCategoryId('');
    setProductType('');
    setIsActive('');
    setPage(1);
  };

  const openCreateModal = () => {
    setEditingProductId(null);
    setFormOpen(true);
  };

  const openEditModal = (productId: string) => {
    setEditingProductId(productId);
    setFormOpen(true);
  };

  const openStockModal = (product: AdminProductListItem) => {
    setStockTarget(product);
    setDeltaInput('10');
    setStockError(null);
  };

  const closeStockModal = () => {
    if (adjustingStock) return;
    setStockTarget(null);
    setStockError(null);
  };

  const parsedDelta = Number(deltaInput);
  const isValidDelta =
    deltaInput.trim() !== '' && Number.isInteger(parsedDelta) && parsedDelta !== 0;

  const handleAdjustStock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!stockTarget) return;

    if (!isValidDelta) {
      setStockError('Số lượng điều chỉnh phải là số nguyên khác 0.');
      return;
    }

    setAdjustingStock(true);
    setStockError(null);
    try {
      const updated = await adjustProductStock(stockTarget.id, parsedDelta);
      showToast({
        type: 'success',
        title: 'Cập nhật tồn kho thành công',
        description: `${stockTarget.name}: tồn kho mới là ${updated.stock}.`,
      });
      setStockTarget(null);
      await fetchProducts();
    } catch (err) {
      const message =
        err instanceof ApiError && err.errorCode === ERROR_CODES.STOCK_WOULD_BE_NEGATIVE
          ? getApiErrorMessage(err)
          : getApiErrorMessage(err, 'Không thể điều chỉnh tồn kho.');
      setStockError(message);
      showToast({
        type: 'error',
        title: 'Điều chỉnh kho thất bại',
        description: message,
      });
    } finally {
      setAdjustingStock(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-900">
            Quản lý sản phẩm &amp; Kho
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Quản lý thông tin sản phẩm, hình ảnh, thuộc tính thực vật và điều chỉnh tồn kho.
          </p>
        </div>
        <Button onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Tạo sản phẩm
        </Button>
      </div>

      {/* Bộ lọc */}
      <div className="rounded-2xl border border-border-warm bg-white p-4">
        <form
          onSubmit={handleSearchSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm theo tên hoặc tên khoa học..."
              className="w-full rounded-xl border border-border-warm bg-white py-2 pl-9 pr-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none"
            />
          </div>

          <select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo danh mục"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả danh mục</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            value={productType}
            onChange={(e) => {
              setProductType(e.target.value as ProductType | '');
              setPage(1);
            }}
            aria-label="Lọc theo loại sản phẩm"
            className="rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
          >
            <option value="">Tất cả loại</option>
            {Object.values(ProductType).map((type) => (
              <option key={type} value={type}>
                {PRODUCT_TYPE_LABELS[type]}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <select
              value={isActive}
              onChange={(e) => {
                setIsActive(e.target.value as '' | 'true' | 'false');
                setPage(1);
              }}
              aria-label="Lọc theo trạng thái"
              className="min-w-0 flex-1 rounded-xl border border-border-warm bg-white px-3 py-2 text-sm text-stone-800 focus:border-forest-700 focus:outline-none"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="true">Đang mở bán</option>
              <option value="false">Đang ẩn</option>
            </select>
            <Button type="submit" variant="secondary" size="md">
              Tìm
            </Button>
          </div>
        </form>

        {(q || categoryId || productType || isActive) && (
          <div className="mt-3 flex items-center justify-between border-t border-border-warm pt-2.5 text-xs text-stone-500">
            <span>Đang áp dụng bộ lọc tìm kiếm</span>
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
          <Button variant="outline" size="sm" onClick={() => void fetchProducts()}>
            Thử lại
          </Button>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-border-warm bg-white">
          <Spinner label="Đang tải danh sách sản phẩm..." />
        </div>
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="Không tìm thấy sản phẩm nào"
          description="Thử thay đổi từ khóa, bộ lọc hoặc tạo sản phẩm mới."
          action={
            <Button onClick={openCreateModal}>
              <Plus className="h-4 w-4" />
              Tạo sản phẩm
            </Button>
          }
        />
      ) : (
        <div className="rounded-2xl border border-border-warm bg-white p-4 sm:p-5">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-border-warm text-left text-sm">
              <thead className="bg-stone-50/80 text-xs font-semibold uppercase tracking-wider text-stone-500">
                <tr>
                  <th className="px-4 py-3">Sản phẩm</th>
                  <th className="px-4 py-3">Loại</th>
                  <th className="px-4 py-3">Giá bán</th>
                  <th className="px-4 py-3">Tồn kho</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Đánh giá</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-warm">
                {products.map((product) => {
                  const thumb = resolveImageUrl(product.thumbnailUrl);
                  return (
                    <tr key={product.id} className="transition-colors hover:bg-stone-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-border-warm bg-stone-100">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={product.name}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-stone-400">
                                <Package className="h-5 w-5" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="max-w-xs truncate font-semibold text-stone-900">
                              {product.name}
                            </p>
                            {product.scientificName && (
                              <p className="max-w-xs truncate text-xs italic text-stone-500">
                                {product.scientificName}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <ProductTypeBadge type={product.productType} />
                      </td>
                      <td className="px-4 py-3 font-medium text-stone-900 whitespace-nowrap">
                        {formatVnd(product.price)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={product.stock > 0 ? 'green' : 'red'}>
                          {product.stock} sp
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Badge tone={product.isActive ? 'green' : 'neutral'}>
                          {product.isActive ? 'Đang bán' : 'Đang ẩn'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-stone-700">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span className="font-medium">{product.avgRating.toFixed(1)}</span>
                          <span className="text-xs text-stone-400">({product.ratingCount})</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openEditModal(product.id)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            Sửa
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => openStockModal(product)}
                          >
                            <Warehouse className="h-3.5 w-3.5" />
                            ± Kho
                          </Button>
                        </div>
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

      {/* Modal Tạo / Sửa sản phẩm */}
      <AdminProductFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        productId={editingProductId}
        categories={categories}
        onSaved={() => void fetchProducts()}
      />

      {/* Modal Điều chỉnh tồn kho */}
      <Modal
        open={Boolean(stockTarget)}
        onClose={closeStockModal}
        title="Điều chỉnh tồn kho"
        subtitle={stockTarget?.name}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" onClick={closeStockModal} disabled={adjustingStock}>
              Hủy
            </Button>
            <Button
              type="submit"
              form="admin-stock-form"
              loading={adjustingStock}
              disabled={!isValidDelta}
            >
              Cập nhật kho
            </Button>
          </>
        }
      >
        {stockTarget && (
          <form id="admin-stock-form" onSubmit={(e) => void handleAdjustStock(e)} className="space-y-4">
            {stockError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {stockError}
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl border border-border-warm bg-stone-50 px-4 py-3">
              <span className="text-sm text-stone-600">Tồn kho hiện tại</span>
              <span className="text-lg font-bold text-forest-900">{stockTarget.stock}</span>
            </div>

            <div>
              <label htmlFor="stock-delta" className="block text-sm font-medium text-stone-800">
                Số lượng điều chỉnh (delta, số nguyên khác 0)
              </label>
              <input
                id="stock-delta"
                type="number"
                step={1}
                value={deltaInput}
                onChange={(e) => setDeltaInput(e.target.value)}
                placeholder="Ví dụ: 10 hoặc -2"
                required
                className="mt-1.5 w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              />

              <div className="mt-2.5 flex flex-wrap gap-2">
                {QUICK_DELTAS.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDeltaInput(String(val))}
                    className={`rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${
                      deltaInput === String(val)
                        ? 'border-forest-900 bg-forest-900 text-white'
                        : 'border-border-warm bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {val > 0 ? `+${val}` : val}
                  </button>
                ))}
              </div>
            </div>

            {isValidDelta && (
              <div className="flex items-center justify-between rounded-xl border border-border-warm bg-white px-4 py-2.5 text-sm">
                <span className="text-stone-600">Tồn kho dự kiến sau cập nhật</span>
                <span
                  className={`font-bold ${
                    stockTarget.stock + parsedDelta < 0 ? 'text-red-600' : 'text-forest-900'
                  }`}
                >
                  {stockTarget.stock + parsedDelta}
                </span>
              </div>
            )}

            <div className="rounded-xl border border-forest-600/20 bg-sage-100/70 px-3.5 py-3 text-xs leading-relaxed text-forest-900">
              <strong>Lưu ý Back-in-Stock:</strong> Khi tăng tồn kho từ <code>0</code> lên{' '}
              <code>&gt; 0</code> đối với sản phẩm đang mở bán, hệ thống sẽ tự động phát thông báo{' '}
              <code>BACK_IN_STOCK</code> đến những khách hàng đã lưu sản phẩm vào Wishlist.
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
