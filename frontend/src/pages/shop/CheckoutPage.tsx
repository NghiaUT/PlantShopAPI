import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Leaf,
  MapPin,
  ShieldCheck,
  Sparkles,
  Terminal,
  Truck,
  UserCheck,
} from 'lucide-react';
import { createOrder, getCustomerOrders } from '../../api/orders';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { formatDateTime, formatVnd, getApiErrorMessage } from '../../lib/format';
import {
  GREEN_POINT_VND_VALUE,
  VIETNAM_PHONE_REGEX,
  calculateOrderPricingPreview,
} from '../../lib/pricing';
import { PaymentMethod, type CreateOrderResponse } from '../../types/api';
import { Button, EmptyState } from '../../components/ui';

export function CheckoutPage() {
  const navigate = useNavigate();
  const { user, refreshProfile } = useAuth();
  const { items, shoppingPlanId, clearShoppingPlanId, clearCart } = useCart();
  const { showToast } = useToast();

  const [receiverName, setReceiverName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(PaymentMethod.COD);
  const [usedPointsInput, setUsedPointsInput] = useState('0');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [autoFilling, setAutoFilling] = useState(false);
  const [vnpayOrder, setVnpayOrder] = useState<CreateOrderResponse | null>(null);

  useEffect(() => {
    if (user?.fullName && !receiverName) {
      setReceiverName(user.fullName);
    }
  }, [user?.fullName, receiverName]);

  const userGreenPoints = user?.greenPoints ?? 0;
  const parsedPoints = Number.parseInt(usedPointsInput, 10);
  const requestedPoints = Number.isNaN(parsedPoints) ? 0 : Math.max(0, parsedPoints);

  const preview = calculateOrderPricingPreview(
    items.map((item) => ({
      unitPrice: item.price,
      quantity: item.quantity,
      productType: item.productType,
      size: item.size,
    })),
    requestedPoints,
    userGreenPoints,
  );

  const handleAutoFill = async () => {
    setFormError(null);
    setAutoFilling(true);
    try {
      const { items: recentOrders } = await getCustomerOrders({ page: 1, limit: 1 });
      if (recentOrders.length > 0) {
        const latest = recentOrders[0];
        setReceiverName(latest.receiverName || user?.fullName || '');
        setPhone(latest.phone || '');
        setAddress(latest.address || '');
        showToast({
          type: 'success',
          title: 'Đã tự động điền thông tin',
          description: 'Đã lấy họ tên, SĐT và địa chỉ từ đơn hàng gần nhất của tài khoản.',
        });
      } else {
        setReceiverName(user?.fullName ?? '');
        showToast({
          type: 'info',
          title: 'Đã điền họ tên từ tài khoản',
          description:
            'Tài khoản chưa có lịch sử đơn hàng để lấy SĐT và địa chỉ, vui lòng nhập bổ sung.',
        });
      }
    } catch (err) {
      if (user?.fullName) {
        setReceiverName(user.fullName);
      }
      showToast({
        type: 'error',
        title: 'Không thể tải lịch sử đơn hàng',
        description: getApiErrorMessage(err),
      });
    } finally {
      setAutoFilling(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast({
        type: 'success',
        title: `Đã sao chép ${label}`,
      });
    } catch {
      showToast({
        type: 'error',
        title: 'Không thể sao chép tự động',
        description: 'Vui lòng bôi đen và sao chép thủ công.',
      });
    }
  };

  if (vnpayOrder) {
    const mockSuccessCmd = `npm run vnpay:mock-ipn -- ${vnpayOrder.id} success`;
    const mockFailCmd = `npm run vnpay:mock-ipn -- ${vnpayOrder.id} fail`;

    return (
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:py-10">
        <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest-800">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-forest-900 sm:text-2xl">
                Đơn hàng VNPay đã được tạo
              </h1>
              <p className="mt-1 text-sm text-stone-600">
                Mã đơn hàng:{' '}
                <span className="font-mono font-semibold text-stone-900">{vnpayOrder.id}</span>
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div className="text-sm leading-relaxed">
                <p className="font-semibold">
                  Lưu ý quan trọng: Liên kết thanh toán (paymentUrl) chỉ được hệ thống trả về duy
                  nhất 1 lần!
                </p>
                <p className="mt-1 text-amber-900/90">
                  Vui lòng mở trang thanh toán ngay hoặc sao chép lại liên kết trước khi rời khỏi
                  màn hình này.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-4 rounded-xl border border-border-warm bg-stone-50/70 p-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-stone-500">Tổng tiền thanh toán</p>
              <p className="mt-0.5 text-lg font-bold text-forest-900">
                {formatVnd(vnpayOrder.totalAmount)}
              </p>
            </div>
            <div>
              <p className="text-stone-500">Hạn thanh toán</p>
              <p className="mt-0.5 font-semibold text-stone-900">
                {vnpayOrder.paymentExpiresAt ? formatDateTime(vnpayOrder.paymentExpiresAt) : '—'}
              </p>
            </div>
          </div>

          {vnpayOrder.paymentUrl && (
            <div className="mt-5 space-y-3">
              <div className="flex flex-wrap gap-3">
                <a
                  href={vnpayOrder.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-forest-900 px-5 text-sm font-medium text-white transition-colors hover:bg-forest-800"
                >
                  Mở cổng thanh toán VNPay
                  <ExternalLink className="h-4 w-4" />
                </a>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => handleCopyText(vnpayOrder.paymentUrl ?? '', 'paymentUrl')}
                >
                  <Copy className="h-4 w-4" />
                  Sao chép paymentUrl
                </Button>
              </div>
              <p className="break-all rounded-lg border border-border-warm bg-stone-50 p-2.5 font-mono text-xs text-stone-600">
                {vnpayOrder.paymentUrl}
              </p>
            </div>
          )}

          <div className="mt-6 rounded-xl border border-border-warm bg-sage-100/50 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-forest-900">
              <Terminal className="h-4 w-4" />
              Hướng dẫn giả lập IPN ở môi trường local
            </div>
            <p className="mt-1 text-xs text-stone-600">
              Chạy một trong hai lệnh CLI sau tại thư mục gốc backend để mô phỏng kết quả IPN từ
              VNPay:
            </p>

            <div className="mt-3 space-y-2.5">
              <div className="flex flex-col justify-between gap-2 rounded-lg border border-border-warm bg-white p-2.5 sm:flex-row sm:items-center">
                <code className="break-all font-mono text-xs text-forest-900">
                  {mockSuccessCmd}
                </code>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleCopyText(mockSuccessCmd, 'lệnh IPN thành công')}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Success
                </Button>
              </div>

              <div className="flex flex-col justify-between gap-2 rounded-lg border border-border-warm bg-white p-2.5 sm:flex-row sm:items-center">
                <code className="break-all font-mono text-xs text-red-700">{mockFailCmd}</code>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleCopyText(mockFailCmd, 'lệnh IPN thất bại')}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Fail
                </Button>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-warm pt-5">
            <Link to="/products">
              <Button variant="ghost">Tiếp tục mua sắm</Button>
            </Link>
            <Link to={`/orders/${vnpayOrder.id}`}>
              <Button variant="primary">Xem chi tiết đơn hàng</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <EmptyState
          icon={<Leaf className="h-6 w-6" />}
          title="Chưa có sản phẩm để thanh toán"
          description="Giỏ hàng của bạn hiện đang trống. Hãy quay lại giỏ hàng hoặc chọn thêm cây xanh trước khi đặt hàng."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link to="/cart">
                <Button variant="outline">
                  <ArrowLeft className="h-4 w-4" />
                  Về giỏ hàng
                </Button>
              </Link>
              <Link to="/products">
                <Button variant="primary">Khám phá sản phẩm</Button>
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = receiverName.trim();
    const trimmedPhone = phone.trim();
    const trimmedAddress = address.trim();

    if (trimmedName.length < 2) {
      setFormError('Vui lòng nhập họ tên người nhận (tối thiểu 2 ký tự).');
      return;
    }
    if (!VIETNAM_PHONE_REGEX.test(trimmedPhone)) {
      setFormError('Số điện thoại Việt Nam không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).');
      return;
    }
    if (trimmedAddress.length < 5) {
      setFormError('Vui lòng nhập địa chỉ giao hàng chi tiết hơn.');
      return;
    }

    setSubmitting(true);
    try {
      const order = await createOrder({
        items: items.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
        })),
        receiverName: trimmedName,
        phone: trimmedPhone,
        address: trimmedAddress,
        paymentMethod,
        usedPoints: preview.usedPoints,
        ...(shoppingPlanId ? { shoppingPlanId } : {}),
      });

      clearCart();
      await refreshProfile();

      if (paymentMethod === PaymentMethod.COD) {
        showToast({
          type: 'success',
          title: 'Đặt hàng thành công!',
          description: 'Đơn hàng COD của bạn đã được tiếp nhận.',
        });
        navigate(`/orders/${order.id}`);
        return;
      }

      setVnpayOrder(order);
      showToast({
        type: 'success',
        title: 'Đã tạo đơn hàng VNPay',
        description: 'Vui lòng hoàn tất thanh toán trước khi hết hạn.',
      });
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Không thể tạo đơn hàng.');
      setFormError(msg);
      showToast({
        type: 'error',
        title: 'Đặt hàng thất bại',
        description: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:py-10">
      <div className="mb-6">
        <Link
          to="/cart"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:text-forest-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại giỏ hàng
        </Link>

        {shoppingPlanId && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-forest-600/30 bg-sage-100/60 px-4 py-3 text-sm text-forest-900">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 shrink-0 text-forest-700" />
              <span>
                Đơn hàng đang liên kết với kế hoạch mua sắm{' '}
                <Link
                  to={`/agent/checkout/${shoppingPlanId}`}
                  className="font-mono text-xs font-semibold underline hover:text-forest-700"
                >
                  {shoppingPlanId}
                </Link>
              </span>
            </div>
            <button
              type="button"
              onClick={clearShoppingPlanId}
              className="text-xs font-medium text-stone-600 underline hover:text-stone-900"
            >
              Gỡ liên kết
            </button>
          </div>
        )}
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
          Thanh toán đơn hàng
        </h1>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-6 lg:col-span-7">
          {formError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {formError}
            </div>
          )}

          <section className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-semibold text-forest-900">
                <MapPin className="h-5 w-5 text-forest-700" />
                Thông tin nhận hàng
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={autoFilling}
                onClick={handleAutoFill}
              >
                <UserCheck className="h-4 w-4" />
                Tự động điền
              </Button>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="receiverName"
                  className="mb-1.5 block text-sm font-medium text-stone-700"
                >
                  Họ và tên người nhận
                </label>
                <input
                  id="receiverName"
                  type="text"
                  required
                  value={receiverName}
                  onChange={(e) => setReceiverName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="h-11 w-full rounded-xl border border-border-warm bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                />
              </div>

              <div>
                <label htmlFor="phone" className="mb-1.5 block text-sm font-medium text-stone-700">
                  Số điện thoại
                </label>
                <input
                  id="phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0901234567"
                  className="h-11 w-full rounded-xl border border-border-warm bg-white px-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                />
              </div>

              <div>
                <label htmlFor="address" className="mb-1.5 block text-sm font-medium text-stone-700">
                  Địa chỉ giao hàng
                </label>
                <textarea
                  id="address"
                  rows={3}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố"
                  className="w-full rounded-xl border border-border-warm bg-white px-3.5 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                />
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2 text-base font-semibold text-forest-900">
              <CreditCard className="h-5 w-5 text-forest-700" />
              Phương thức thanh toán
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  paymentMethod === PaymentMethod.COD
                    ? 'border-forest-800 bg-sage-100/60'
                    : 'border-border-warm bg-white hover:bg-stone-50'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value={PaymentMethod.COD}
                  checked={paymentMethod === PaymentMethod.COD}
                  onChange={() => setPaymentMethod(PaymentMethod.COD)}
                  className="mt-1 accent-forest-900"
                />
                <div>
                  <p className="text-sm font-semibold text-stone-900">
                    Thanh toán khi nhận hàng (COD)
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Kiểm tra cây và thanh toán trực tiếp cho nhân viên giao hàng.
                  </p>
                </div>
              </label>

              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${
                  paymentMethod === PaymentMethod.VNPAY
                    ? 'border-forest-800 bg-sage-100/60'
                    : 'border-border-warm bg-white hover:bg-stone-50'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value={PaymentMethod.VNPAY}
                  checked={paymentMethod === PaymentMethod.VNPAY}
                  onChange={() => setPaymentMethod(PaymentMethod.VNPAY)}
                  className="mt-1 accent-forest-900"
                />
                <div>
                  <p className="text-sm font-semibold text-stone-900">Thanh toán VNPay</p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Thanh toán trực tuyến qua cổng VNPay (tối đa 2 đơn chờ thanh toán).
                  </p>
                </div>
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm sm:p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-base font-semibold text-forest-900">
                <Sparkles className="h-5 w-5 text-forest-700" />
                Sử dụng Green Points
              </div>
              <span className="rounded-full bg-sage-100 px-3 py-1 text-xs font-semibold text-forest-900">
                Số dư: {userGreenPoints} điểm
              </span>
            </div>

            <p className="text-xs leading-relaxed text-stone-500">
              1 Green Point = {formatVnd(GREEN_POINT_VND_VALUE)}. Đơn hàng này được dùng tối đa{' '}
              <span className="font-semibold text-stone-800">{preview.allowedMaxPoints}</span> điểm
              (hạn mức theo giá trị đơn: {preview.maxUsedPoints} điểm).
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              <input
                type="number"
                min={0}
                max={preview.allowedMaxPoints}
                value={usedPointsInput}
                onChange={(e) => setUsedPointsInput(e.target.value)}
                disabled={preview.allowedMaxPoints === 0}
                aria-label="Số Green Points muốn dùng"
                className="h-10 w-36 rounded-xl border border-border-warm bg-white px-3 text-sm font-medium text-stone-900 focus:border-forest-700 focus:outline-none focus:ring-2 focus:ring-forest-600/20 disabled:bg-stone-100"
              />
              <Button
                type="button"
                variant="secondary"
                size="md"
                disabled={preview.allowedMaxPoints === 0}
                onClick={() => setUsedPointsInput(String(preview.allowedMaxPoints))}
              >
                Dùng tối đa ({preview.allowedMaxPoints})
              </Button>
              {preview.usedPoints > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setUsedPointsInput('0')}
                >
                  Đặt lại 0
                </Button>
              )}
            </div>
          </section>
        </div>

        <aside className="rounded-2xl border border-border-warm bg-white p-5 shadow-sm lg:sticky lg:top-24 lg:col-span-5">
          <h2 className="text-lg font-semibold text-forest-900">Tóm tắt đơn hàng</h2>

          <div className="mt-4 max-h-64 space-y-3 overflow-y-auto border-b border-border-warm pb-4">
            {items.map((item) => (
              <div key={item.productId} className="flex items-start justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium text-stone-900">{item.name}</p>
                  <p className="text-xs text-stone-500">
                    {formatVnd(item.price)} × {item.quantity}
                  </p>
                </div>
                <span className="shrink-0 font-semibold text-stone-900">
                  {formatVnd(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 space-y-2.5 border-b border-border-warm pb-4 text-sm">
            <div className="flex items-center justify-between text-stone-600">
              <span>Tiền hàng</span>
              <span className="font-medium text-stone-900">{formatVnd(preview.subtotal)}</span>
            </div>

            <div className="flex items-center justify-between text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <Truck className="h-4 w-4 text-stone-400" />
                Phí vận chuyển
              </span>
              <span className="font-medium text-stone-900">
                {preview.shippingFee === 0 ? 'Miễn phí' : formatVnd(preview.shippingFee)}
              </span>
            </div>

            {preview.hasLargePlantSurcharge && (
              <p className="text-xs text-amber-700">
                Bao gồm phụ thu 20.000 ₫ cho cây kích thước lớn.
              </p>
            )}

            {preview.discountAmount > 0 && (
              <div className="flex items-center justify-between text-forest-800">
                <span>Giảm giá ({preview.usedPoints} Green Points)</span>
                <span className="font-semibold">-{formatVnd(preview.discountAmount)}</span>
              </div>
            )}

            <div className="flex items-center justify-between text-stone-600">
              <span>Điểm tích lũy sau giao hàng</span>
              <span className="font-semibold text-forest-800">+{preview.earnedPoints} điểm</span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between">
            <span className="text-base font-semibold text-stone-900">Tổng thanh toán</span>
            <span className="text-2xl font-bold text-forest-900">
              {formatVnd(preview.totalAmount)}
            </span>
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            className="mt-5 w-full"
          >
            <ShieldCheck className="h-4 w-4" />
            {paymentMethod === PaymentMethod.VNPAY ? 'Đặt hàng & Thanh toán VNPay' : 'Xác nhận đặt hàng'}
          </Button>
        </aside>
      </form>
    </div>
  );
}
