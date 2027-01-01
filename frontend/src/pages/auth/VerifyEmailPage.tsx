import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, KeyRound, MailCheck } from 'lucide-react';
import { verifyEmailToken } from '../../api/auth';
import { Button, Spinner } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { getApiErrorMessage } from '../../lib/format';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const { isAuthenticated, refreshProfile } = useAuth();

  const urlToken = searchParams.get('token')?.trim() ?? '';

  const [manualToken, setManualToken] = useState(urlToken);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runVerification = useCallback(
    async (tokenToVerify: string) => {
      const cleaned = tokenToVerify.trim();
      if (!cleaned) {
        setErrorMessage('Vui lòng nhập mã xác thực (token) từ email.');
        return;
      }

      setIsVerifying(true);
      setErrorMessage(null);
      try {
        const result = await verifyEmailToken(cleaned);
        if (result.verified) {
          setIsVerified(true);
          if (isAuthenticated) {
            await refreshProfile();
          }
        } else {
          setErrorMessage('Không thể xác thực email với mã token này.');
        }
      } catch (err) {
        setIsVerified(false);
        setErrorMessage(getApiErrorMessage(err, 'Xác thực email thất bại.'));
      } finally {
        setIsVerifying(false);
      }
    },
    [isAuthenticated, refreshProfile],
  );

  useEffect(() => {
    if (!urlToken) return;
    setManualToken(urlToken);
    void runVerification(urlToken);
  }, [urlToken, runVerification]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await runVerification(manualToken);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-canvas px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-lg space-y-6">
        <div className="text-center">
          <div className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-200 text-forest-900">
            <MailCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            Xác thực địa chỉ email
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Hoàn tất xác thực email để mở khóa toàn bộ quyền lợi và nhận thông báo đơn hàng.
          </p>
        </div>

        <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm sm:p-7">
          {isVerifying && (
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <Spinner label="Đang kiểm tra mã xác thực email..." />
            </div>
          )}

          {!isVerifying && isVerified && (
            <div className="space-y-5">
              <div className="flex items-start gap-3 rounded-xl border border-forest-600/25 bg-sage-100/70 p-4">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-forest-700" />
                <div>
                  <h2 className="text-sm font-semibold text-forest-900">
                    Email của bạn đã được xác thực thành công!
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-stone-700">
                    Trạng thái xác thực đã được cập nhật vào tài khoản (thao tác xác thực có tính
                    idempotent — mở lại liên kết này vẫn giữ nguyên trạng thái đã xác thực).
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Link to="/account" className="flex-1">
                  <Button variant="primary" className="w-full">
                    Về trang tài khoản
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

          {!isVerifying && !isVerified && (
            <div className="space-y-5">
              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="verify-token-input"
                    className="mb-1.5 block text-sm font-medium text-stone-800"
                  >
                    Mã xác thực (Token)
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                    <input
                      id="verify-token-input"
                      type="text"
                      value={manualToken}
                      onChange={(e) => setManualToken(e.target.value)}
                      placeholder="Dán token nhận được từ email (Mailpit)..."
                      className="h-11 w-full rounded-xl border border-border-warm bg-white pl-10 pr-3.5 font-mono text-xs text-stone-900 placeholder:font-sans placeholder:text-sm placeholder:text-stone-400 focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-stone-500">
                    Nếu bạn mở liên kết trực tiếp từ email, hệ thống sẽ tự động điền và xác thực.
                  </p>
                </div>

                <Button type="submit" variant="primary" size="lg" className="w-full">
                  Xác thực ngay
                </Button>
              </form>

              <div className="flex items-center justify-between border-t border-border-warm pt-4 text-sm">
                <Link
                  to={isAuthenticated ? '/account' : '/login'}
                  className="font-medium text-forest-900 hover:underline"
                >
                  {isAuthenticated ? 'Quay lại tài khoản' : 'Đi tới đăng nhập'}
                </Link>
                <Link to="/" className="text-stone-500 hover:text-forest-900">
                  Về trang chủ
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
