import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Leaf,
  Minus,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { resolveImageUrl } from '../../lib/api-client';
import { PRODUCT_SIZE_LABELS, formatVnd } from '../../lib/format';
import {
  FREE_SHIPPING_SUBTOTAL_THRESHOLD,
  calculateOrderPricingPreview,
} from '../../lib/pricing';
import { Button, EmptyState, ProductTypeBadge } from '../../components/ui';

export function CartPage() {
  const { items, totalItems, updateQuantity, removeItem, clearCart } = useCart();
  const { isAuthenticated, isCustomer, isAdmin } = useAuth();

  const pricing = calculateOrderPricingPreview(
    items.map((item) => ({
      unitPrice: item.price,
      quantity: item.quantity,
      productType: item.productType,
      size: item.size,
    })),
    0,
    0,
  );

  const remainingForFreeShip = Math.max(0, FREE_SHIPPING_SUBTOTAL_THRESHOLD - pricing.subtotal);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" />}
          title="Giỏ hàng của bạn đang trống"
          description="Hãy khám phá thêm các loại cây cảnh, chậu trồng và phụ kiện chăm sóc cây để làm xanh không gian sống."
          action={
            <Link to="/products">
              <Button variant="primary">
                Khám phá sản phẩm
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            Giỏ hàng
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Bạn đang có <span className="font-semibold text-forest-900">{totalItems}</span> sản phẩm
            trong giỏ hàng.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={clearCart}>
          <Trash2 className="h-4 w-4" />
          Xóa toàn bộ
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 lg:col-span-8">
          {items.map((item) => {
            const imageUrl = resolveImageUrl(item.thumbnailUrl);
            const maxQty = Math.max(1, Math.min(99, item.stock));

            return (
              <div
                key={item.productId}
                className="flex flex-col gap-4 rounded-2xl border border-border-warm bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:p-5"
              >
                <Link
                  to={`/products/${item.productId}`}
                  className="h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border-warm bg-sage-100/60"
                >
                  {imageUrl ? (
                    <img
                      src={imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-forest-700/50">
                      <Leaf className="h-7 w-7" />
                    </div>
                  )}
                </Link>

                <div className="min-w-0 flex-1">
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
                    className="mt-1.5 block truncate text-base font-semibold text-stone-900 hover:text-forest-800"
                  >
                    {item.name}
                  </Link>

                  <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-stone-500">
                    <span>Đơn giá: {formatVnd(item.price)}</span>
                    <span>•</span>
                    <span>Kho còn: {item.stock}</span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
                  <p className="text-base font-bold text-forest-900">
                    {formatVnd(item.price * item.quantity)}
                  </p>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center rounded-xl border border-border-warm bg-stone-50">
                      <button
                        type="button"
                        aria-label={`Giảm số lượng ${item.name}`}
                        disabled={item.quantity <= 1}
                        onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-l-xl text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[2.25rem] text-center text-sm font-semibold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Tăng số lượng ${item.name}`}
                        disabled={item.quantity >= maxQty}
                        onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-r-xl text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      aria-label={`Xóa ${item.name} khỏi giỏ hàng`}
                      onClick={() => removeItem(item.productId)}
                      className="rounded-xl p-2 text-stone-400 transition-colors hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <aside className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm lg:sticky lg:top-24 lg:col-span-4">
          <h2 className="text-lg font-semibold text-forest-900">Tạm tính đơn hàng</h2>

          <div className="mt-4 space-y-3 border-b border-border-warm pb-4 text-sm">
            <div className="flex items-center justify-between text-stone-600">
              <span>Tiền hàng ({totalItems} sản phẩm)</span>
              <span className="font-medium text-stone-900">{formatVnd(pricing.subtotal)}</span>
            </div>

            <div className="flex items-start justify-between gap-2 text-stone-600">
              <span>Phí vận chuyển dự kiến</span>
              <span className="font-medium text-stone-900">
                {pricing.shippingFee === 0 ? 'Miễn phí' : formatVnd(pricing.shippingFee)}
              </span>
            </div>

            <div className="rounded-xl bg-sage-100/70 p-3 text-xs leading-relaxed text-forest-900">
              <div className="flex items-start gap-2">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-forest-700" />
                <div>
                  {pricing.shippingFee === 0 ? (
                    <p>Đơn hàng từ {formatVnd(FREE_SHIPPING_SUBTOTAL_THRESHOLD)} được miễn phí vận chuyển.</p>
                  ) : (
                    <p>
                      Phí cơ bản 30.000 ₫ (miễn phí cho đơn từ{' '}
                      {formatVnd(FREE_SHIPPING_SUBTOTAL_THRESHOLD)} — thiếu{' '}
                      <span className="font-semibold">{formatVnd(remainingForFreeShip)}</span>).
                    </p>
                  )}
                  {pricing.hasLargePlantSurcharge && (
                    <p className="mt-1 text-amber-800">
                      Đã bao gồm phụ thu vận chuyển cây kích thước lớn (+20.000 ₫).
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-forest-700" />
                Green Points dự kiến tích lũy
              </span>
              <span className="font-semibold text-forest-800">+{pricing.earnedPoints} điểm</span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-base font-semibold text-stone-900">Tổng tạm tính</span>
            <span className="text-xl font-bold text-forest-900">
              {formatVnd(pricing.totalAmount)}
            </span>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Bạn có thể áp dụng Green Points ở bước thanh toán để giảm trực tiếp giá trị đơn hàng.
          </p>

          <div className="mt-5 space-y-3">
            {isCustomer && (
              <Link to="/checkout" className="block">
                <Button variant="primary" size="lg" className="w-full">
                  Tiến hành đặt hàng
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            )}

            {!isAuthenticated && (
              <div className="space-y-2.5">
                <Link to="/login" className="block">
                  <Button variant="primary" size="lg" className="w-full">
                    Đăng nhập để đặt hàng
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <p className="text-center text-xs text-stone-500">
                  Giỏ hàng của bạn được lưu tự động. Đăng nhập bằng tài khoản Khách hàng để tiếp tục
                  thanh toán.
                </p>
              </div>
            )}

            {isAdmin && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">
                Bạn đang đăng nhập với vai trò Quản trị viên. Chỉ tài khoản Khách hàng mới có thể
                tiến hành đặt đơn hàng.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
