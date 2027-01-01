import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { UserRole } from '../../types/api';
import { Spinner } from '../ui';

export function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <Spinner label="Đang kiểm tra phiên đăng nhập..." />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <Outlet />;
}

export function RequireRole({ role }: { role: UserRole }) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return <Spinner label="Đang kiểm tra quyền truy cập..." />;
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (user.role !== role) {
    return <Navigate to={user.role === UserRole.ADMIN ? '/admin/products' : '/'} replace />;
  }

  return <Outlet />;
}

export function GuestOnly() {
  const { user, isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <Spinner label="Đang tải..." />;
  }

  if (isAuthenticated && user) {
    return <Navigate to={user.role === UserRole.ADMIN ? '/admin/products' : '/'} replace />;
  }

  return <Outlet />;
}
