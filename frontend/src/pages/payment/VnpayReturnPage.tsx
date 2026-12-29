import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Info,
  Package,
  XCircle,
} from 'lucide-react';
import { verifyVnpayReturn } from '../../api/auth';
import {
  Button,
  OrderStatusBadge,
  PaymentStatusBadge,
  Spinner,
} from '../../components/ui';
import { getApiErrorMessage } from '../../lib/format';
import type { VnpayReturnResponse } from '../../types/api';

function getVnpResponseDescription(code: string): string {
  if (code === '00') {
    return 'Thanh toán thành công trên cổng VNPay (mã 00)';
  }
  if (code === '24') {
    return 'Giao dịch bị hủy bởi người dùng trên cổng VNPay (mã 24)';
  }
  return `Giao dịch chưa hoàn tất hoặc thất bại trên cổng VNPay (mã ${code || 'không xác định'})`;
}

export function VnpayReturnPage() {
  const location = useLocation();
  const [data, setData] = useState<VnpayReturnResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    const verify = async () => {
      if (!location.search) {
        if (active) {
          setErrorMessage('Thiếu tham số phản hồi từ cổng thanh toán VNPay.');
          setIsLoading(false);
        }
        return;
      }

      setIsLoading(true);
      setErrorMessage(null);
      try {
        const result = await verifyVnpayReturn(location.search);
        if (active) {
          setData(result);
        }
      } catch (err) {
        if (active) {
          setErrorMessage(
            getApiErrorMessage(err, 'Không thể xác minh chữ ký phản hồi từ VNPay.'),
          );
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    };

    void verify();

    return () => {
      active = false;
    };
  }, [location.search]);

  const isVnpSuccess = data?.vnpResponseCode === '00';

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-canvas px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-xl space-y-6">
        <div className="text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-200 text-forest-900">
            <CreditCard className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            Kết quả thanh toán VNPay
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Xác thực chữ ký phản hồi từ cổng thanh toán trực tuyến VNPay.
          </p>
        </div>

        <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm sm:p-7">
          {isLoading && (
            <div className="py-8">
              <Spinner label="Đang kiểm tra chữ ký và trạng thái giao dịch VNPay..." />
            </div>
          )}

          {!isLoading && errorMessage && (
            <div className="space-y-5">
              <div
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="font-semibold">Xác minh phản hồi VNPay thất bại</p>
                  <p className="mt-1 text-xs leading-relaxed">{errorMessage}</p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link to="/orders" className="flex-1">
                  <Button variant="primary" className="w-full">
                    Xem danh sách đơn hàng
                  </Button>
                </Link>
                <Link to="/" className="flex-1">
                  <Button variant="outline" className="w-full">
                    Về trang chủ
                  </Button>
                </Link>
              </div>
            </div>
          )}

          {!isLoading && data && (
            <div className="space-y-6">
              <div
                className={`flex items-start gap-3 rounded-xl border p-4 ${
                  isVnpSuccess
                    ? 'border-forest-600/25 bg-sage-100/70 text-forest-900'
                    : 'border-red-200 bg-red-50 text-red-800'
                }`}
              >
                {isVnpSuccess ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest-700" />
                ) : (
                  <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                )}
                <div>
                  <p className="text-sm font-semibold">
                    {getVnpResponseDescription(data.vnpResponseCode)}
                  </p>
                  <p className="mt-1 text-xs opacity-90">
                    Mã phản hồi VNPay (<code className="font-mono">vnp_ResponseCode</code>):{' '}
                    <span className="font-mono font-semibold">{data.vnpResponseCode}</span>
                  </p>
                </div>
              </div>

              <dl className="grid gap-3.5 rounded-xl border border-border-warm bg-canvas p-4 text-sm">
                <div className="flex flex-col justify-between gap-1 sm:flex-row sm:items-center">
                  <dt className="text-stone-500">Mã đơn hàng</dt>
                  <dd className="break-all font-mono text-xs font-semibold text-stone-900">
                    {data.orderId}
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border-warm pt-3">
                  <dt className="text-stone-500">Trạng thái đơn hàng</dt>
                  <dd>
                    <OrderStatusBadge status={data.orderStatus} />
                  </dd>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border-warm pt-3">
                  <dt className="text-stone-500">Trạng thái thanh toán</dt>
                  <dd>
                    <PaymentStatusBadge status={data.paymentStatus} />
                  </dd>
                </div>
              </dl>

              <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/80 p-3.5 text-xs leading-relaxed text-sky-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" />
                <p>
                  <strong>Lưu ý:</strong> Trang kết quả{' '}
                  <code className="font-mono">vnpay-return</code> chỉ kiểm tra chữ ký và đọc trạng
                  thái hiện tại của đơn hàng. Trạng thái thanh toán chính thức (
                  <code className="font-mono">PAID</code> / <code className="font-mono">FAILED</code>
                  ) được hệ thống cập nhật tự động thông qua webhook{' '}
                  <code className="font-mono">vnpay-ipn</code> từ VNPay.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link to={`/orders/${data.orderId}`} className="flex-1">
                  <Button variant="primary" className="w-full">
                    <Package className="h-4 w-4" />
                    Xem chi tiết đơn hàng
                  </Button>
                </Link>
                <Link to="/" className="flex-1">
                  <Button variant="outline" className="w-full">
                    Về trang chủ
                  </Button>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
