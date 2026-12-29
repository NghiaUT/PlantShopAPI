import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  FolderTree,
  Leaf,
  LogOut,
  MessageSquareMore,
  Package,
  ShoppingCart,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive
        ? 'bg-forest-900 text-white'
        : 'text-stone-700 hover:bg-stone-100 hover:text-forest-900'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-canvas lg:flex-row">
      <aside className="w-full border-b border-border-warm bg-white lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex h-16 items-center justify-between border-b border-border-warm px-5">
          <Link to="/admin/products" className="flex items-center gap-2 text-forest-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-forest-900 text-white">
              <Leaf className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold leading-none">PlantShop</p>
              <p className="mt-0.5 text-[11px] font-medium text-forest-700">Admin Panel</p>
            </div>
          </Link>
        </div>

        <nav className="flex gap-1 overflow-x-auto p-3 lg:flex-col">
          <NavLink to="/admin/categories" className={linkClass}>
            <FolderTree className="h-4 w-4 shrink-0" />
            <span>Danh mục</span>
          </NavLink>
          <NavLink to="/admin/products" className={linkClass}>
            <Package className="h-4 w-4 shrink-0" />
            <span>Sản phẩm &amp; Kho</span>
          </NavLink>
          <NavLink to="/admin/orders" className={linkClass}>
            <ShoppingCart className="h-4 w-4 shrink-0" />
            <span>Đơn hàng</span>
          </NavLink>
          <NavLink to="/admin/reviews" className={linkClass}>
            <MessageSquareMore className="h-4 w-4 shrink-0" />
            <span>Kiểm duyệt đánh giá</span>
          </NavLink>
        </nav>

        <div className="hidden border-t border-border-warm p-4 lg:mt-auto lg:block">
          <div className="mb-3 rounded-xl bg-stone-50 p-3">
            <p className="truncate text-sm font-semibold text-stone-900">{user?.fullName}</p>
            <p className="truncate text-xs text-stone-500">{user?.email}</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <Link
              to="/"
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Về trang bán hàng
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Đăng xuất
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border-warm bg-white px-4 lg:hidden">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Storefront
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600"
          >
            <LogOut className="h-3.5 w-3.5" />
            Đăng xuất
          </button>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
