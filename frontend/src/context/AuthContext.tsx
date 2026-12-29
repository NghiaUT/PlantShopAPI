import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AUTH_EXPIRED_EVENT,
  apiGet,
  apiPost,
  clearStoredTokens,
  getStoredTokens,
  setStoredTokens,
  type AuthExpiredDetail,
} from '../lib/api-client';
import {
  ERROR_CODES,
  UserRole,
  type LoginResponse,
  type RegisterResponse,
  type UserProfile,
} from '../types/api';
import { useToast } from './ToastContext';

interface RegisterPayload {
  email: string;
  password: string;
  fullName: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isCustomer: boolean;
  login: (email: string, password: string) => Promise<UserProfile>;
  loginWithGoogle: (idToken: string) => Promise<UserProfile>;
  register: (payload: RegisterPayload) => Promise<RegisterResponse>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile | null>;
  setSessionFromTokens: (accessToken: string, refreshToken: string) => Promise<UserProfile>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const { showToast } = useToast();
  const navigate = useNavigate();

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setUser(null);
      return null;
    }
    try {
      const profile = await apiGet<UserProfile>('/api/v1/users/me');
      setUser(profile);
      return profile;
    } catch {
      clearStoredTokens();
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const { accessToken, refreshToken } = getStoredTokens();
      if (accessToken || refreshToken) {
        try {
          const profile = await apiGet<UserProfile>('/api/v1/users/me');
          if (active) setUser(profile);
        } catch {
          clearStoredTokens();
          if (active) setUser(null);
        }
      }
      if (active) setIsLoading(false);
    };
    void init();

    const handleExpired = (event: Event) => {
      const detail = (event as CustomEvent<AuthExpiredDetail>).detail;
      setUser(null);

      if (window.location.pathname !== '/login') {
        const message =
          detail?.errorCode === ERROR_CODES.TOKEN_REUSE_DETECTED
            ? 'Phát hiện phiên đăng nhập bất thường. Hệ thống đã đăng xuất toàn bộ thiết bị để bảo vệ tài khoản.'
            : 'Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại để tiếp tục.';

        showToast({
          type: 'error',
          title: 'Phiên đăng nhập đã hết hạn',
          description: message,
          toastId: 'session-expired',
          autoClose: false,
          actionLabel: 'Đăng nhập lại',
          onClose: () => {
            if (window.location.pathname !== '/login') {
              navigate('/login', { replace: true });
            }
          },
        });
      }
    };

    window.addEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    return () => {
      active = false;
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleExpired);
    };
  }, [navigate, showToast]);

  const setSessionFromTokens = useCallback(
    async (accessToken: string, refreshToken: string): Promise<UserProfile> => {
      setStoredTokens(accessToken, refreshToken);
      const profile = await apiGet<UserProfile>('/api/v1/users/me');
      setUser(profile);
      return profile;
    },
    [],
  );

  const login = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      const data = await apiPost<LoginResponse>(
        '/api/v1/auth/login',
        { email, password },
        { auth: false },
      );
      return setSessionFromTokens(data.accessToken, data.refreshToken);
    },
    [setSessionFromTokens],
  );

  const loginWithGoogle = useCallback(
    async (idToken: string): Promise<UserProfile> => {
      const data = await apiPost<LoginResponse>(
        '/api/v1/auth/google',
        { idToken },
        { auth: false },
      );
      return setSessionFromTokens(data.accessToken, data.refreshToken);
    },
    [setSessionFromTokens],
  );

  const register = useCallback(async (payload: RegisterPayload): Promise<RegisterResponse> => {
    return apiPost<RegisterResponse>('/api/v1/auth/register', payload, { auth: false });
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const { refreshToken } = getStoredTokens();
    try {
      if (refreshToken) {
        await apiPost('/api/v1/auth/logout', { refreshToken }, { auth: false });
      }
    } catch {
      // Ignore logout API errors so local session always clears cleanly.
    } finally {
      clearStoredTokens();
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: user !== null,
        isAdmin: user?.role === UserRole.ADMIN,
        isCustomer: user?.role === UserRole.CUSTOMER,
        login,
        loginWithGoogle,
        register,
        logout,
        refreshProfile,
        setSessionFromTokens,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
