import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Leaf,
  Lock,
  Mail,
  Sparkles,
} from 'lucide-react';
import { Button } from '../../components/ui';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage } from '../../lib/format';
import { UserRole, type UserProfile } from '../../types/api';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleInitializeConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
}

interface GoogleRenderButtonOptions {
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  width?: number;
}

interface GoogleAccountsId {
  initialize: (config: GoogleInitializeConfig) => void;
  renderButton: (parent: HTMLElement, options: GoogleRenderButtonOptions) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

interface LocationState {
  from?: {
    pathname?: string;
  };
}

interface SeedAccount {
  label: string;
  description: string;
  email: string;
  password: string;
}

const SEED_ACCOUNTS: SeedAccount[] = [
  {
    label: 'Admin',
    description: 'Quản trị viên hệ thống',
    email: 'admin@plantshop.local',
    password: 'PlantShop@123',
  },
  {
    label: 'Customer 1',
    description: 'Đã xác thực email, có Green Points & 3 đơn DELIVERED',
    email: 'customer1@plantshop.local',
    password: 'PlantShop@123',
  },
  {
    label: 'Customer 2',
    description: 'Chưa xác thực email',
    email: 'customer2@plantshop.local',
    password: 'PlantShop@123',
  },
];

const GOOGLE_GSI_SRC = 'https://accounts.google.com/gsi/client';

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, loginWithGoogle } = useAuth();
  const { showToast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showManualGoogle, setShowManualGoogle] = useState(false);
  const [manualIdToken, setManualIdToken] = useState('');
  const [isGoogleSubmitting, setIsGoogleSubmitting] = useState(false);

  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();

  const redirectAfterLogin = useCallback(
    (profile: UserProfile) => {
      showToast({
        type: 'success',
        title: 'Đăng nhập thành công',
        description: `Chào mừng ${profile.fullName} quay trở lại PlantShop.`,
      });
      if (profile.role === UserRole.ADMIN) {
        navigate('/admin/products', { replace: true });
        return;
      }
      const state = location.state as LocationState | null;
      const target = state?.from?.pathname || '/';
      navigate(target, { replace: true });
    },
    [location.state, navigate, showToast],
  );

  const handleGoogleCredential = useCallback(
    async (idToken: string) => {
      setErrorMessage(null);
      setIsGoogleSubmitting(true);
      try {
        const profile = await loginWithGoogle(idToken);
        redirectAfterLogin(profile);
      } catch (err) {
        setErrorMessage(getApiErrorMessage(err, 'Đăng nhập Google thất bại.'));
      } finally {
        setIsGoogleSubmitting(false);
      }
    },
    [loginWithGoogle, redirectAfterLogin],
  );

  useEffect(() => {
    if (!googleClientId) return;

    let active = true;

    const initGoogleButton = () => {
      if (!active || !googleButtonRef.current) return;
      const googleId = window.google?.accounts?.id;
      if (!googleId) return;

      googleButtonRef.current.innerHTML = '';
      googleId.initialize({
        client_id: googleClientId,
        callback: (response: GoogleCredentialResponse) => {
          if (response.credential) {
            void handleGoogleCredential(response.credential);
          } else {
            setErrorMessage('Không nhận được thông tin xác thực từ Google.');
          }
        },
      });
      googleId.renderButton(googleButtonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        width: 360,
      });
    };

    if (window.google?.accounts?.id) {
      initGoogleButton();
      return () => {
        active = false;
      };
    }

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_GSI_SRC}"]`,
    );

    const onLoad = () => {
      initGoogleButton();
    };

    if (!script) {
      script = document.createElement('script');
      script.src = GOOGLE_GSI_SRC;
      script.async = true;
      script.defer = true;
      script.addEventListener('load', onLoad);
      document.head.appendChild(script);
    } else {
      script.addEventListener('load', onLoad);
    }

    return () => {
      active = false;
      script?.removeEventListener('load', onLoad);
    };
  }, [googleClientId, handleGoogleCredential]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setIsSubmitting(true);
    try {
      const profile = await login(trimmedEmail, password);
      redirectAfterLogin(profile);
    } catch (err) {
      setErrorMessage(getApiErrorMessage(err, 'Đăng nhập thất bại.'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualGoogleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = manualIdToken.trim();
    if (!token) {
      setErrorMessage('Vui lòng dán Google ID Token trước khi gửi.');
      return;
    }
    await handleGoogleCredential(token);
  };

  const handleFillSeedAccount = (account: SeedAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setErrorMessage(null);
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-canvas px-4 py-10 sm:py-14">
      <div className="mx-auto w-full max-w-md space-y-6">
        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-full bg-sage-100 px-3.5 py-1.5 text-xs font-semibold text-forest-900 transition-colors hover:bg-sage-200"
          >
            <Leaf className="h-3.5 w-3.5 text-forest-700" />
            PlantShop Botanical
          </Link>
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-forest-900 sm:text-3xl">
            Đăng nhập tài khoản
          </h1>
          <p className="mt-1.5 text-sm text-stone-600">
            Quản lý đơn hàng, Green Points và danh sách cây yêu thích của bạn.
          </p>
        </div>

        <div className="rounded-2xl border border-border-warm bg-white p-6 shadow-sm sm:p-7">
          {errorMessage && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-sm font-medium text-stone-800"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ban@example.com"
                  className="h-11 w-full rounded-xl border border-border-warm bg-white pl-10 pr-3.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-sm font-medium text-stone-800"
              >
                Mật khẩu
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu"
                  className="h-11 w-full rounded-xl border border-border-warm bg-white pl-10 pr-10 text-sm text-stone-900 placeholder:text-stone-400 focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-600"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              disabled={isGoogleSubmitting}
              className="w-full"
            >
              Đăng nhập
            </Button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-border-warm" />
            <span className="text-xs font-medium uppercase tracking-wider text-stone-400">
              Hoặc tiếp tục với
            </span>
            <div className="h-px flex-1 bg-border-warm" />
          </div>

          {googleClientId ? (
            <div className="flex flex-col items-center gap-2">
              <div ref={googleButtonRef} className="flex min-h-[44px] justify-center" />
              {isGoogleSubmitting && (
                <p className="text-xs text-stone-500">Đang xác thực tài khoản Google...</p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-border-warm bg-canvas p-3.5 text-xs text-stone-700">
              <p className="font-semibold text-forest-900">
                Google OAuth 2.0 chưa được cấu hình Client ID
              </p>
              <p className="mt-1 leading-relaxed text-stone-600">
                Để bật nút đăng nhập Google, hãy thêm{' '}
                <code className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[11px]">
                  VITE_GOOGLE_CLIENT_ID
                </code>{' '}
                trong <code className="font-mono text-[11px]">frontend/.env</code> và{' '}
                <code className="rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[11px]">
                  GOOGLE_CLIENT_ID
                </code>{' '}
                ở backend.
              </p>

              <button
                type="button"
                onClick={() => setShowManualGoogle((prev) => !prev)}
                className="mt-2.5 inline-flex items-center gap-1.5 font-medium text-forest-800 hover:text-forest-900"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Test thủ công với Google ID Token</span>
                {showManualGoogle ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>

              {showManualGoogle && (
                <form onSubmit={handleManualGoogleSubmit} className="mt-3 space-y-2.5">
                  <textarea
                    rows={3}
                    value={manualIdToken}
                    onChange={(e) => setManualIdToken(e.target.value)}
                    placeholder="Dán idToken để gửi tới POST /api/v1/auth/google..."
                    className="w-full rounded-xl border border-border-warm bg-white p-2.5 font-mono text-xs text-stone-800 placeholder:text-stone-400 focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    loading={isGoogleSubmitting}
                    className="w-full"
                  >
                    Đăng nhập bằng ID Token
                  </Button>
                </form>
              )}
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-border-warm pt-4 text-sm">
            <span className="text-stone-600">
              Chưa có tài khoản?{' '}
              <Link
                to="/register"
                className="font-semibold text-forest-900 underline-offset-4 hover:underline"
              >
                Đăng ký ngay
              </Link>
            </span>
            <Link to="/" className="text-stone-500 hover:text-forest-900">
              Về trang chủ
            </Link>
          </div>
        </div>

        <div className="rounded-2xl border border-border-warm bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-forest-900">
            <Sparkles className="h-4 w-4 text-forest-700" />
            <span>Tài khoản mẫu (Seed Data)</span>
          </div>
          <p className="mt-1 text-xs text-stone-500">
            Nhấn để điền nhanh thông tin vào biểu mẫu (không tự động đăng nhập).
          </p>
          <div className="mt-3 grid gap-2">
            {SEED_ACCOUNTS.map((account) => (
              <button
                key={account.email}
                type="button"
                onClick={() => handleFillSeedAccount(account)}
                className="flex flex-col items-start rounded-xl border border-border-warm bg-canvas px-3.5 py-2.5 text-left transition-colors hover:border-forest-600/40 hover:bg-sage-100/60"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-forest-900">{account.label}</span>
                  <span className="font-mono text-[11px] text-stone-500">{account.email}</span>
                </div>
                <span className="mt-0.5 text-[11px] text-stone-600">{account.description}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
