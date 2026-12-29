import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertCircle, Info, RotateCcw, Search, SlidersHorizontal, Sprout } from 'lucide-react';
import { getCategories, getProducts, type ProductSortOption } from '../../api/catalog';
import { ProductCard } from '../../components/product/ProductCard';
import { Button, EmptyState, Pagination, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { apiDelete, apiGetPaginated, apiPost } from '../../lib/api-client';
import {
  CARE_LEVEL_LABELS,
  LIGHT_LABELS,
  PRODUCT_TYPE_LABELS,
  getApiErrorMessage,
} from '../../lib/format';
import {
  CareLevel,
  LightRequirement,
  ProductType,
  type Category,
  type PaginationMeta,
  type PublicProductListItem,
  type WishlistItem,
} from '../../types/api';

const SORT_OPTIONS: Array<{ value: ProductSortOption; label: string }> = [
  { value: 'newest', label: 'Mới nhất' },
  { value: 'price_asc', label: 'Giá tăng dần' },
  { value: 'price_desc', label: 'Giá giảm dần' },
  { value: 'rating_desc', label: 'Đánh giá cao nhất' },
];

const VALID_SORTS = new Set<ProductSortOption>(['newest', 'price_asc', 'price_desc', 'rating_desc']);

function parseEnumParam<T extends string>(value: string | null, validValues: readonly T[]): T | '' {
  if (!value) return '';
  return (validValues as readonly string[]).includes(value) ? (value as T) : '';
}

function parseNonNegativeNumber(value: string | null): number | undefined {
  if (!value || !value.trim()) return undefined;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { isCustomer } = useAuth();
  const { showToast } = useToast();

  // Đọc bộ lọc từ URL search params
  const qParam = searchParams.get('q') ?? '';
  const categoryIdParam = searchParams.get('categoryId') ?? '';
  const productTypeParam = parseEnumParam(
    searchParams.get('productType'),
    Object.values(ProductType),
  );
  const minPriceParam = searchParams.get('minPrice') ?? '';
  const maxPriceParam = searchParams.get('maxPrice') ?? '';
  const lightParam = parseEnumParam(
    searchParams.get('lightRequirement'),
    Object.values(LightRequirement),
  );
  const careParam = parseEnumParam(searchParams.get('careLevel'), Object.values(CareLevel));
  const petParamRaw = searchParams.get('isPetFriendly');
  const isPetFriendlyParam: '' | 'true' | 'false' =
    petParamRaw === 'true' || petParamRaw === 'false' ? petParamRaw : '';

  const sortRaw = searchParams.get('sort') as ProductSortOption | null;
  const sortParam: ProductSortOption = sortRaw && VALID_SORTS.has(sortRaw) ? sortRaw : 'newest';

  const pageRaw = Number(searchParams.get('page') ?? '1');
  const pageParam = Number.isInteger(pageRaw) && pageRaw >= 1 ? pageRaw : 1;

  // Input state cục bộ cho ô tìm kiếm & khoảng giá trước khi submit
  const [searchInput, setSearchInput] = useState(qParam);
  const [minPriceInput, setMinPriceInput] = useState(minPriceParam);
  const [maxPriceInput, setMaxPriceInput] = useState(maxPriceParam);

  useEffect(() => {
    setSearchInput(qParam);
  }, [qParam]);

  useEffect(() => {
    setMinPriceInput(minPriceParam);
    setMaxPriceInput(maxPriceParam);
  }, [minPriceParam, maxPriceParam]);

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<PublicProductListItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Wishlist state (cho CUSTOMER)
  const [wishlistIds, setWishlistIds] = useState<Set<string>>(new Set());
  const [wishlistBusyIds, setWishlistBusyIds] = useState<Set<string>>(new Set());

  const hasCareFilter = Boolean(lightParam || careParam || isPetFriendlyParam);

  const minPriceNum = parseNonNegativeNumber(minPriceParam);
  const maxPriceNum = parseNonNegativeNumber(maxPriceParam);
  const priceRangeError =
    minPriceNum !== undefined && maxPriceNum !== undefined && minPriceNum > maxPriceNum
      ? 'Giá tối thiểu không được lớn hơn giá tối đa.'
      : null;

  const updateParams = useCallback(
    (updates: Record<string, string | null>, resetPage = true) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, val] of Object.entries(updates)) {
          if (val === null || val === '') {
            next.delete(key);
          } else {
            next.set(key, val);
          }
        }
        if (resetPage) {
          next.delete('page');
        }
        return next;
      });
    },
    [setSearchParams],
  );

  // Tải danh mục 1 lần
  useEffect(() => {
    let active = true;
    getCategories()
      .then((cats) => {
        if (active) setCategories(cats.filter((c) => c.isActive));
      })
      .catch(() => {
        // Danh mục lỗi không chặn danh sách sản phẩm
      });
    return () => {
      active = false;
    };
  }, []);

  // Tải wishlist nếu là CUSTOMER
  useEffect(() => {
    if (!isCustomer) {
      setWishlistIds(new Set());
      return;
    }
    let active = true;
    apiGetPaginated<WishlistItem>('/api/v1/wishlists?page=1&limit=50')
      .then((res) => {
        if (!active) return;
        setWishlistIds(new Set(res.items.map((item) => item.productId)));
      })
      .catch(() => {
        // Bỏ qua nếu không tải được wishlist
      });
    return () => {
      active = false;
    };
  }, [isCustomer]);

  // Tải danh sách sản phẩm theo query params
  useEffect(() => {
    if (priceRangeError) {
      setLoading(false);
      setError(priceRangeError);
      setProducts([]);
      setMeta(null);
      return;
    }

    let active = true;
    setLoading(true);
    setError(null);

    getProducts({
      q: qParam || undefined,
      categoryId: categoryIdParam || undefined,
      productType: productTypeParam || undefined,
      minPrice: minPriceNum,
      maxPrice: maxPriceNum,
      lightRequirement: lightParam || undefined,
      careLevel: careParam || undefined,
      isPetFriendly: isPetFriendlyParam || undefined,
      sort: sortParam,
      page: pageParam,
      limit: 12,
    })
      .then((res) => {
        if (!active) return;
        setProducts(res.items);
        setMeta(res.meta);
      })
      .catch((err) => {
        if (!active) return;
        setError(getApiErrorMessage(err, 'Không thể tải danh sách sản phẩm'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    qParam,
    categoryIdParam,
    productTypeParam,
    minPriceNum,
    maxPriceNum,
    lightParam,
    careParam,
    isPetFriendlyParam,
    sortParam,
    pageParam,
    priceRangeError,
  ]);

  const handleToggleWishlist = useCallback(
    async (productId: string) => {
      if (!isCustomer) return;
      const currentlyWishlisted = wishlistIds.has(productId);
      setWishlistBusyIds((prev) => new Set(prev).add(productId));

      try {
        if (currentlyWishlisted) {
          await apiDelete(`/api/v1/wishlists/${productId}`);
          setWishlistIds((prev) => {
            const next = new Set(prev);
            next.delete(productId);
            return next;
          });
          showToast({ type: 'info', title: 'Đã xóa khỏi danh sách yêu thích' });
        } else {
          await apiPost(`/api/v1/wishlists/${productId}`);
          setWishlistIds((prev) => new Set(prev).add(productId));
          showToast({ type: 'success', title: 'Đã thêm vào danh sách yêu thích' });
        }
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Không thể cập nhật yêu thích',
          description: getApiErrorMessage(err),
        });
      } finally {
        setWishlistBusyIds((prev) => {
          const next = new Set(prev);
          next.delete(productId);
          return next;
        });
      }
    },
    [isCustomer, wishlistIds, showToast],
  );

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    updateParams({
      q: searchInput.trim() || null,
      minPrice: minPriceInput.trim() || null,
      maxPrice: maxPriceInput.trim() || null,
    });
  };

  const handleResetFilters = () => {
    setSearchInput('');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSearchParams(new URLSearchParams());
  };

  const hasActiveFilters = useMemo(
    () =>
      Boolean(
        qParam ||
        categoryIdParam ||
        productTypeParam ||
        minPriceParam ||
        maxPriceParam ||
        lightParam ||
        careParam ||
        isPetFriendlyParam ||
        sortParam !== 'newest',
      ),
    [
      qParam,
      categoryIdParam,
      productTypeParam,
      minPriceParam,
      maxPriceParam,
      lightParam,
      careParam,
      isPetFriendlyParam,
      sortParam,
    ],
  );

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Cửa hàng PlantShop</h1>
          <p className="mt-1 text-sm text-stone-600">
            Tìm kiếm cây cảnh, chậu trồng, đất & phân bón phù hợp với nhu cầu của bạn
          </p>
        </div>
        {hasActiveFilters && (
          <Button variant="ghost" size="sm" onClick={handleResetFilters}>
            <RotateCcw className="h-4 w-4" />
            Đặt lại bộ lọc
          </Button>
        )}
      </div>

      {/* Thanh tìm kiếm & Bộ lọc */}
      <form
        onSubmit={handleSearchSubmit}
        className="space-y-4 rounded-2xl border border-border-warm bg-white p-4 sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm tên cây, tên khoa học (hỗ trợ không dấu)..."
              className="h-10 w-full rounded-xl border border-border-warm bg-canvas pl-10 pr-4 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-600 focus:bg-white focus:outline-none"
            />
          </div>
          <Button type="submit" variant="primary" size="md">
            <SlidersHorizontal className="h-4 w-4" />
            Áp dụng tìm kiếm
          </Button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Danh mục */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Danh mục</label>
            <select
              value={categoryIdParam}
              onChange={(e) => updateParams({ categoryId: e.target.value || null })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              <option value="">Tất cả danh mục</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Loại sản phẩm */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Loại sản phẩm</label>
            <select
              value={productTypeParam}
              onChange={(e) => updateParams({ productType: e.target.value || null })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              <option value="">Tất cả loại</option>
              {Object.values(ProductType).map((type) => (
                <option key={type} value={type}>
                  {PRODUCT_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          {/* Khoảng giá */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Giá tối thiểu (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              value={minPriceInput}
              onChange={(e) => setMinPriceInput(e.target.value)}
              placeholder="Ví dụ: 50000"
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 placeholder:text-stone-400 focus:border-forest-600 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Giá tối đa (VNĐ)
            </label>
            <input
              type="number"
              min={0}
              step={1000}
              value={maxPriceInput}
              onChange={(e) => setMaxPriceInput(e.target.value)}
              placeholder="Ví dụ: 500000"
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 placeholder:text-stone-400 focus:border-forest-600 focus:outline-none"
            />
          </div>

          {/* Ánh sáng */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Ánh sáng</label>
            <select
              value={lightParam}
              onChange={(e) => updateParams({ lightRequirement: e.target.value || null })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              <option value="">Tất cả mức sáng</option>
              {Object.values(LightRequirement).map((light) => (
                <option key={light} value={light}>
                  {LIGHT_LABELS[light]}
                </option>
              ))}
            </select>
          </div>

          {/* Mức độ chăm sóc */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Mức độ chăm sóc
            </label>
            <select
              value={careParam}
              onChange={(e) => updateParams({ careLevel: e.target.value || null })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              <option value="">Tất cả mức độ</option>
              {Object.values(CareLevel).map((care) => (
                <option key={care} value={care}>
                  {CARE_LEVEL_LABELS[care]}
                </option>
              ))}
            </select>
          </div>

          {/* An toàn thú cưng */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">
              Thân thiện thú cưng
            </label>
            <select
              value={isPetFriendlyParam}
              onChange={(e) => updateParams({ isPetFriendly: e.target.value || null })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              <option value="">Tất cả</option>
              <option value="true">An toàn cho thú cưng</option>
              <option value="false">Không an toàn / Cần lưu ý</option>
            </select>
          </div>

          {/* Sắp xếp */}
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-600">Sắp xếp theo</label>
            <select
              value={sortParam}
              onChange={(e) => updateParams({ sort: e.target.value })}
              className="h-10 w-full rounded-xl border border-border-warm bg-white px-3 text-sm text-stone-800 focus:border-forest-600 focus:outline-none"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasCareFilter && (
          <div className="flex items-center gap-2 rounded-xl bg-sage-100/80 px-3.5 py-2 text-xs font-medium text-forest-900">
            <Info className="h-4 w-4 shrink-0 text-forest-700" />
            <span>Bộ lọc chăm sóc tự động lọc nhóm Cây cảnh.</span>
          </div>
        )}
      </form>

      {/* Kết quả */}
      {loading ? (
        <Spinner label="Đang tìm kiếm sản phẩm..." />
      ) : error ? (
        <EmptyState
          icon={<AlertCircle className="h-6 w-6 text-red-600" />}
          title="Không thể hiển thị sản phẩm"
          description={error}
          action={
            <Button variant="outline" size="sm" onClick={handleResetFilters}>
              Đặt lại bộ lọc
            </Button>
          }
        />
      ) : products.length === 0 ? (
        <EmptyState
          icon={<Sprout className="h-6 w-6" />}
          title="Không tìm thấy sản phẩm phù hợp"
          description="Hãy thử thay đổi từ khóa hoặc nới lỏng bộ lọc để xem thêm nhiều lựa chọn hơn."
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={handleResetFilters}>
                Xóa tất cả bộ lọc
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isWishlisted={isCustomer ? wishlistIds.has(product.id) : undefined}
                onToggleWishlist={isCustomer ? handleToggleWishlist : undefined}
                wishlistBusy={wishlistBusyIds.has(product.id)}
              />
            ))}
          </div>

          <Pagination
            meta={meta}
            onPageChange={(nextPage) => {
              updateParams({ page: String(nextPage) }, false);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        </>
      )}
    </div>
  );
}
