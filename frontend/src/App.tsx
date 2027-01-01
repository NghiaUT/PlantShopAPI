import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { MainLayout } from './components/layout/MainLayout';
import { AdminLayout } from './components/layout/AdminLayout';
import { GuestOnly, RequireAuth, RequireRole } from './components/layout/RouteGuards';
import { UserRole } from './types/api';
import { Button, EmptyState } from './components/ui';

// Shop & Catalog
import { HomePage } from './pages/shop/HomePage';
import { ProductsPage } from './pages/shop/ProductsPage';
import { ProductDetailPage } from './pages/shop/ProductDetailPage';
import { PlantMatchPage } from './pages/shop/PlantMatchPage';
import { CartPage } from './pages/shop/CartPage';
import { CheckoutPage } from './pages/shop/CheckoutPage';

// Auth & Payment Return
import { LoginPage } from './pages/auth/LoginPage';
import { RegisterPage } from './pages/auth/RegisterPage';
import { VerifyEmailPage } from './pages/auth/VerifyEmailPage';
import { VnpayReturnPage } from './pages/payment/VnpayReturnPage';

// Customer Account & Orders
import { AccountPage } from './pages/account/AccountPage';
import { WishlistPage } from './pages/account/WishlistPage';
import { NotificationsPage } from './pages/account/NotificationsPage';
import { OrdersPage } from './pages/orders/OrdersPage';
import { OrderDetailPage } from './pages/orders/OrderDetailPage';

// Agent-Native Phase 4
import { AgentHubPage } from './pages/agent/AgentHubPage';
import { ShoppingPlansPage } from './pages/agent/ShoppingPlansPage';
import { CarePlansPage } from './pages/agent/CarePlansPage';

// Admin
import { AdminCategoriesPage } from './pages/admin/AdminCategoriesPage';
import { AdminProductsPage } from './pages/admin/AdminProductsPage';
import { AdminOrdersPage } from './pages/admin/AdminOrdersPage';
import { AdminReviewsPage } from './pages/admin/AdminReviewsPage';

function NotFoundPage() {
  return (
    <EmptyState
      title="Không tìm thấy trang (404)"
      description="Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi."
      action={
        <Link to="/">
          <Button>Về trang chủ</Button>
        </Link>
      }
    />
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        {/* Public routes */}
        <Route path="/" element={<HomePage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/products/:id" element={<ProductDetailPage />} />
        <Route path="/plant-match" element={<PlantMatchPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/payments/vnpay-return" element={<VnpayReturnPage />} />

        {/* Guest only */}
        <Route element={<GuestOnly />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        {/* Authenticated (Customer & Admin) */}
        <Route element={<RequireAuth />}>
          <Route path="/account" element={<AccountPage />} />
        </Route>

        {/* Customer only */}
        <Route element={<RequireRole role={UserRole.CUSTOMER} />}>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/orders" element={<OrdersPage />} />
          <Route path="/orders/:id" element={<OrderDetailPage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/agent-hub" element={<AgentHubPage />} />
          <Route path="/plans" element={<ShoppingPlansPage />} />
          <Route path="/agent/checkout/:planId" element={<ShoppingPlansPage />} />
          <Route path="/care-plans" element={<CarePlansPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>

      {/* Admin Panel */}
      <Route element={<RequireRole role={UserRole.ADMIN} />}>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/products" replace />} />
          <Route path="categories" element={<AdminCategoriesPage />} />
          <Route path="products" element={<AdminProductsPage />} />
          <Route path="orders" element={<AdminOrdersPage />} />
          <Route path="reviews" element={<AdminReviewsPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
