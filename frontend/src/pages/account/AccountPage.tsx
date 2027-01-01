import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Heart,
  Leaf,
  Mail,
  Package,
  RefreshCw,
  Send,
  Shield,
  SlidersHorizontal,
  User,
} from 'lucide-react';
import { requestVerifyEmail } from '../../api/auth';
import { Badge, Button, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { ApiError } from '../../lib/api-client';
import { formatDateTime, formatVnd, getApiErrorMessage } from '../../lib/format';
import { ERROR_CODES, UserRole } from '../../types/api';

const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.ADMIN]: 'Quản trị viên (ADMIN)',
  [UserRole.CUSTOMER]: 'Khách hàng (CUSTOMER)',
};

export function AccountPage() {
  const { user, isLoading, isAdmin, isCustomer, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSendingVerify, setIsSendingVerify] = useState(false);
  const [verifySent, setVerifySent] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const mailpitUrl = (import.meta.env.VITE_MAILPIT_URL || 'http://localhost:8025').trim();

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshProfile();
      showToast({
        type: 'info',
        title: 'Đã làm mới thông tin tài khoản',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRequestVerifyEmail = async () => {
    setIsSendingVerify(true);
    setVerifyError(null);
    try {
      const res = await requestVerifyEmail();
      if (res.sent) {
        setVerifySent(true);
        showToast({
          type: 'success',
          title: 'Đã gửi email xác thực',
          description: 'Vui lòng kiểm tra hộp thư (hoặc Mailpit) để lấy liên kết/mã xác thực.',
        });
      }
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.statusCode === 429 || err.errorCode === ERROR_CODES.TOO_MANY_REQUESTS)
      ) {
        const rateLimitMsg =
          'Bạn đã gửi yêu cầu quá nhiều lần (429 Too Many Requests). Vui lòng đợi ít phút trước khi gửi lại email xác thực.';
        setVerifyError(rateLimitMsg);
        showToast({
          type: 'error',
          title: 'Giới hạn tần suất gửi email',
          description: rateLimitMsg,
        });
      } else {
        const msg = getApiErrorMessage(err, 'Không thể gửi email xác thực.');
        setVerifyError(msg);
        showToast({
          type: 'error',
          title: 'Gửi email thất bại',
          description: msg,
        });
      }
    } finally {
      setIsSendingVerify(false);
    }
  };

  if (isLoading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <Spinner label="Đang tải thông tin tài khoản..." />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="rounded-2xl border border-border-warm bg-white p-8 shadow-sm">
          <h1 className="text-xl font-bold text-forest-900">Bạn chưa đăng nhập</h1>
          <p className="mt-2 text-sm text-stone-600">
            Vui lòng đăng nhập để xem thông tin tài khoản và Green Points của bạn.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link to="/login">
              <Button variant="primary">Đăng nhập</Button>
            </Link>
            <Link to="/">
              <Button variant="outline">Về trang chủ</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-canvas px-4 py-8 sm:py-10">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
              Tài khoản của tôi
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              Quản lý hồ sơ cá nhân, trạng thái xác thực email và quyền lợi thành viên.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            loading={isRefreshing}
            onClick={handleRefresh}
            className="self-start sm:self-auto"
          >
            <RefreshCw className="h-4 w-4" />
            Làm mới hồ sơ
          </Button>
        </div>

        {isCustomer && !user.isEmailVerified && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-5 shadow-sm">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div className="space-y-1.5">
                  <h2 className="text-sm font-semibold text-amber-950">
                    Email của bạn chưa được xác thực
                  </h2>
                  <p className="text-xs leading-relaxed text-amber-900">
                    Hãy xác thực email để đảm bảo an toàn tài khoản và nhận thông báo quan trọng từ
                    PlantShop.
                  </p>
                  {verifySent && (
                    <p className="text-xs font-medium text-forest-900">
                      Email xác thực đã được gửi! Hãy kiểm tra hộp thư Mailpit hoặc mở trang nhập
                      mã xác thực.
                    </p>
                  )}
                  {verifyError && (
                    <p className="text-xs font-medium text-red-700" role="alert">
                      {verifyError}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  loading={isSendingVerify}
                  onClick={handleRequestVerifyEmail}
                >
                  <Send className="h-3.5 w-3.5" />
                  Gửi email xác thực
                </Button>
                <a
                  href={mailpitUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100/60"
                >
                  Mở Mailpit
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
                <Link to="/verify-email">
                  <Button variant="outline" size="sm">
                    Nhập token xác thực
                  </Button>
                </Link>
              </div>
            </div>
          </div>
        )}

        <div className="grid gap-6 md:grid-cols-3">
          <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm md:col-span-2">
            <div className="flex items-center justify-between border-b border-border-warm pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-sage-200 text-forest-900">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-stone-900">{user.fullName}</h2>
                  <p className="text-xs text-stone-500">{user.email}</p>
                </div>
              </div>
              <Badge tone={user.isEmailVerified ? 'green' : 'amber'}>
                {user.isEmailVerified ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Đã xác thực email
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Chưa xác thực email
                  </>
                )}
              </Badge>
            </div>

            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-border-warm bg-canvas p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                  <User className="h-3.5 w-3.5" />
                  Họ và tên
                </dt>
                <dd className="mt-1 text-sm font-semibold text-stone-900">{user.fullName}</dd>
              </div>

              <div className="rounded-xl border border-border-warm bg-canvas p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                  <Mail className="h-3.5 w-3.5" />
                  Địa chỉ email
                </dt>
                <dd className="mt-1 break-all text-sm font-semibold text-stone-900">
                  {user.email}
                </dd>
              </div>

              <div className="rounded-xl border border-border-warm bg-canvas p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                  <Shield className="h-3.5 w-3.5" />
                  Vai trò
                </dt>
                <dd className="mt-1 text-sm font-semibold text-forest-900">
                  {ROLE_LABELS[user.role]}
                </dd>
              </div>

              <div className="rounded-xl border border-border-warm bg-canvas p-3.5">
                <dt className="flex items-center gap-1.5 text-xs font-medium text-stone-500">
                  <Calendar className="h-3.5 w-3.5" />
                  Ngày tham gia
                </dt>
                <dd className="mt-1 text-sm font-semibold text-stone-900">
                  {formatDateTime(user.createdAt)}
                </dd>
              </div>
            </dl>
          </div>

          {isCustomer ? (
            <div className="flex flex-col justify-between rounded-2xl border border-forest-600/25 bg-gradient-to-br from-forest-900 to-forest-700 p-6 text-white shadow-sm">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-sage-100">
                  <Leaf className="h-3.5 w-3.5" />
                  Green Points
                </div>
                <p className="mt-4 text-3xl font-bold tracking-tight">
                  {user.greenPoints} <span className="text-base font-medium text-sage-200">điểm</span>
                </p>
                <p className="mt-1 text-sm font-medium text-sage-100">
                  Tương đương {formatVnd(user.greenPoints * 1000)}
                </p>
              </div>

              <div className="mt-5 rounded-xl bg-white/10 p-3.5 text-xs leading-relaxed text-sage-100">
                <p className="font-semibold text-white">Quy tắc tích &amp; dùng điểm:</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    Tích <strong>1 điểm / 20.000 ₫</strong> giá trị sau giảm giá khi đơn hàng đạt
                    trạng thái <strong>DELIVERED</strong>.
                  </li>
                  <li>
                    Tiêu tối đa <strong>floor(tạm tính / 10.000)</strong> điểm cho mỗi đơn hàng (1
                    điểm = 1.000 ₫).
                  </li>
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-between rounded-2xl border border-border-warm bg-white p-6 shadow-sm">
              <div>
                <Badge tone="green">Quản trị viên</Badge>
                <h3 className="mt-3 text-base font-semibold text-forest-900">
                  Trung tâm vận hành PlantShop
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-stone-600">
                  Bạn đang đăng nhập với quyền Admin. Truy cập khu vực quản trị để quản lý danh
                  mục, sản phẩm, tồn kho, đơn hàng và đánh giá.
                </p>
              </div>
              <Link to="/admin/products" className="mt-5">
                <Button variant="primary" className="w-full">
                  <SlidersHorizontal className="h-4 w-4" />
                  Mở trang Quản trị
                </Button>
              </Link>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-forest-900">Truy cập nhanh</h2>
          {isCustomer ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Link
                to="/orders"
                className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas p-4 transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-200 text-forest-900">
                  <Package className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900">Đơn hàng của tôi</p>
                  <p className="text-xs text-stone-500">Theo dõi &amp; đánh giá đơn</p>
                </div>
              </Link>

              <Link
                to="/wishlist"
                className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas p-4 transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-200 text-forest-900">
                  <Heart className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900">Danh sách yêu thích</p>
                  <p className="text-xs text-stone-500">Sản phẩm đã lưu</p>
                </div>
              </Link>

              <Link
                to="/notifications"
                className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas p-4 transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-200 text-forest-900">
                  <Bell className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900">Thông báo</p>
                  <p className="text-xs text-stone-500">Cảnh báo có hàng trở lại</p>
                </div>
              </Link>
            </div>
          ) : isAdmin ? (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Link
                to="/admin/products"
                className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas p-4 transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-200 text-forest-900">
                  <SlidersHorizontal className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900">Quản lý sản phẩm</p>
                  <p className="text-xs text-stone-500">Thêm, sửa, cập nhật tồn kho</p>
                </div>
              </Link>

              <Link
                to="/admin/orders"
                className="flex items-center gap-3 rounded-xl border border-border-warm bg-canvas p-4 transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sage-200 text-forest-900">
                  <Package className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-stone-900">Quản lý đơn hàng</p>
                  <p className="text-xs text-stone-500">Xác nhận &amp; cập nhật vận chuyển</p>
                </div>
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
