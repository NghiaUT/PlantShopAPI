import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Bot,
  ClipboardList,
  Heart,
  Leaf,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Sprout,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import {
  NOTIFICATIONS_UPDATED_EVENT,
  apiGetPaginated,
  checkHealth,
} from '../../lib/api-client';
import type { NotificationItem } from '../../types/api';
import { Button } from '../ui';

const MAILPIT_URL = import.meta.env.VITE_MAILPIT_URL || 'http://localhost:8025';

export function MainLayout() {
  const { user, isAuthenticated, isAdmin, isCustomer, logout } = useAuth();
  const { totalItems } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  const loadUnreadCount = useCallback(async () => {
    if (!isCustomer) {
      setUnreadCount(0);
      return;
    }
    try {
      const res = await apiGetPaginated<NotificationItem>(
        '/api/v1/notifications?page=1&limit=20',
      );
      setUnreadCount(res.items.filter((n) => !n.isRead).length);
    } catch {
      // Ignore silent badge fetch error.
    }
  }, [isCustomer]);

  useEffect(() => {
    void loadUnreadCount();
    const handleUpdate = () => {
      void loadUnreadCount();
    };
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
  }, [loadUnreadCount]);

  useEffect(() => {
    let active = true;
    checkHealth()
      .then(() => {
        if (active) setApiHealthy(true);
      })
      .catch(() => {
        if (active) setApiHealthy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!userMenuOpen) {
      return;
    }
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  const handleLogout = async () => {
    await logout();
    setMobileOpen(false);
    setUserMenuOpen(false);
    navigate('/');
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-sage-200/80 text-forest-900'
        : 'text-stone-700 hover:bg-stone-100 hover:text-forest-900'
    }`;

  const dropdownItemClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-sage-200/80 text-forest-900'
        : 'text-stone-700 hover:bg-stone-100 hover:text-forest-900'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="sticky top-0 z-30 border-b border-border-warm bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2 text-forest-900">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-forest-900 text-white">
                <Leaf className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold tracking-tight">PlantShop</span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              <NavLink to="/" end className={navClass}>
                Trang chủ
              </NavLink>
              <NavLink to="/products" className={navClass}>
                Sản phẩm
              </NavLink>
              <NavLink to="/plant-match" className={navClass}>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-forest-700" />
                  Gợi ý cây
                </span>
              </NavLink>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              to="/cart"
              aria-label="Giỏ hàng"
              className="relative flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              <ShoppingBag className="h-5 w-5" />
              <span className="hidden sm:inline">Giỏ hàng</span>
              {totalItems > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-forest-900 px-1.5 text-[11px] font-semibold text-white">
                  {totalItems}
                </span>
              )}
            </Link>

            {isCustomer && (
              <>
                <Link
                  to="/wishlist"
                  aria-label="Yêu thích"
                  title="Danh sách yêu thích"
                  className="hidden h-10 w-10 items-center justify-center rounded-xl text-stone-700 hover:bg-stone-100 sm:flex"
                >
                  <Heart className="h-5 w-5" />
                </Link>
                <Link
                  to="/notifications"
                  aria-label="Thông báo"
                  title="Thông báo"
                  className="relative hidden h-10 w-10 items-center justify-center rounded-xl text-stone-700 hover:bg-stone-100 sm:flex"
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </Link>
                <Link
                  to="/orders"
                  className="hidden items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 lg:flex"
                >
                  <Package className="h-4 w-4" />
                  Đơn hàng
                </Link>
              </>
            )}

            {isAdmin && (
              <Link to="/admin/products" className="hidden sm:block">
                <Button variant="secondary" size="sm">
                  <ShieldCheck className="h-4 w-4" />
                  Quản trị Admin
                </Button>
              </Link>
            )}

            {isAuthenticated && user ? (
              <div ref={userMenuRef} className="relative hidden md:block">
                <button
                  type="button"
                  onClick={() => setUserMenuOpen((prev) => !prev)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  aria-label="Menu tài khoản"
                  className="flex items-center gap-2 rounded-xl border border-border-warm bg-stone-50 px-3 py-1.5 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-100"
                >
                  <Menu className="h-4 w-4 text-stone-600" />
                  <User className="h-4 w-4 text-forest-800" />
                  <span className="max-w-32 truncate">{user.fullName}</span>
                  {isCustomer && (
                    <span className="rounded-full bg-sage-200 px-2 py-0.5 text-xs font-semibold text-forest-900">
                      {user.greenPoints} điểm
                    </span>
                  )}
                </button>

                {userMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-border-warm bg-white p-1.5 shadow-lg"
                  >
                    <NavLink
                      to="/account"
                      role="menuitem"
                      onClick={() => setUserMenuOpen(false)}
                      className={dropdownItemClass}
                    >
                      <User className="h-4 w-4 text-forest-700" />
                      Thông tin tài khoản
                    </NavLink>

                    {isCustomer && (
                      <>
                        <div className="my-1 border-t border-border-warm" />
                        <NavLink
                          to="/plans"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className={dropdownItemClass}
                        >
                          <ClipboardList className="h-4 w-4 text-forest-700" />
                          Kế hoạch
                        </NavLink>
                        <NavLink
                          to="/care-plans"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className={dropdownItemClass}
                        >
                          <Sprout className="h-4 w-4 text-forest-700" />
                          Chăm sóc
                        </NavLink>
                        <NavLink
                          to="/agent-hub"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className={dropdownItemClass}
                        >
                          <Bot className="h-4 w-4 text-forest-700" />
                          Agent Hub
                        </NavLink>
                        <NavLink
                          to="/orders"
                          role="menuitem"
                          onClick={() => setUserMenuOpen(false)}
                          className={({ isActive }) =>
                            `${dropdownItemClass({ isActive })} lg:hidden`
                          }
                        >
                          <Package className="h-4 w-4 text-forest-700" />
                          Đơn hàng của tôi
                        </NavLink>
                      </>
                    )}

                    <div className="my-1 border-t border-border-warm" />
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" />
                      Đăng xuất
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-2 md:flex">
                <Link to="/login">
                  <Button variant="outline" size="sm">
                    Đăng nhập
                  </Button>
                </Link>
                <Link to="/register">
                  <Button variant="primary" size="sm">
                    Đăng ký
                  </Button>
                </Link>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Mở menu"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-stone-700 hover:bg-stone-100 md:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-border-warm bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col gap-1">
              <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navClass}>
                Trang chủ
              </NavLink>
              <NavLink to="/products" onClick={() => setMobileOpen(false)} className={navClass}>
                Sản phẩm
              </NavLink>
              <NavLink to="/plant-match" onClick={() => setMobileOpen(false)} className={navClass}>
                Gợi ý cây (Plant Match)
              </NavLink>
              {isCustomer && (
                <>
                  <NavLink to="/orders" onClick={() => setMobileOpen(false)} className={navClass}>
                    Đơn hàng của tôi
                  </NavLink>
                  <NavLink to="/plans" onClick={() => setMobileOpen(false)} className={navClass}>
                    Kế hoạch mua sắm
                  </NavLink>
                  <NavLink
                    to="/care-plans"
                    onClick={() => setMobileOpen(false)}
                    className={navClass}
                  >
                    Lịch chăm sóc cây
                  </NavLink>
                  <NavLink
                    to="/agent-hub"
                    onClick={() => setMobileOpen(false)}
                    className={navClass}
                  >
                    Agent Hub
                  </NavLink>
                  <NavLink to="/wishlist" onClick={() => setMobileOpen(false)} className={navClass}>
                    Danh sách yêu thích
                  </NavLink>
                  <NavLink
                    to="/notifications"
                    onClick={() => setMobileOpen(false)}
                    className={navClass}
                  >
                    Thông báo {unreadCount > 0 ? `(${unreadCount})` : ''}
                  </NavLink>
                </>
              )}
              {isAdmin && (
                <NavLink
                  to="/admin/products"
                  onClick={() => setMobileOpen(false)}
                  className={navClass}
                >
                  Quản trị Admin
                </NavLink>
              )}
              {isAuthenticated && user ? (
                <>
                  <NavLink to="/account" onClick={() => setMobileOpen(false)} className={navClass}>
                    Tài khoản ({user.fullName})
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="mt-2 rounded-lg px-3 py-2 text-left text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    Đăng xuất
                  </button>
                </>
              ) : (
                <div className="mt-3 flex gap-2">
                  <Link to="/login" className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button variant="outline" className="w-full">
                      Đăng nhập
                    </Button>
                  </Link>
                  <Link to="/register" className="flex-1" onClick={() => setMobileOpen(false)}>
                    <Button variant="primary" className="w-full">
                      Đăng ký
                    </Button>
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </main>

      <footer className="border-t border-border-warm bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-6 text-sm text-stone-500 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <Leaf className="h-4 w-4 text-forest-700" />
            <span className="font-medium text-stone-800">PlantShop</span>
            <span>— Không gian xanh cho mọi ngôi nhà</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  apiHealthy === true
                    ? 'bg-emerald-500'
                    : apiHealthy === false
                      ? 'bg-red-500'
                      : 'bg-stone-300'
                }`}
              />
              API: {apiHealthy === true ? 'Đang hoạt động' : apiHealthy === false ? 'Mất kết nối' : 'Đang kiểm tra'}
            </span>
            <a
              href="http://localhost:3000/docs"
              target="_blank"
              rel="noreferrer"
              className="hover:text-forest-800 hover:underline"
            >
              Swagger /docs
            </a>
            <a
              href={MAILPIT_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-forest-800 hover:underline"
            >
              Mailpit UI
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
