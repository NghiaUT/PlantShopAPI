import {
  apiDelete,
  apiGet,
  apiGetPaginated,
  apiPatch,
  apiPost,
  apiUploadFile,
  buildQueryString,
} from '../lib/api-client';
import type {
  AdminProductDetail,
  AdminProductListItem,
  AdminReviewListItem,
  Category,
  CreateProductPayload,
  OrderDetail,
  OrderListItem,
  OrderStatus,
  PaginationMeta,
  PaymentMethod,
  PaymentStatus,
  ProductType,
  ReviewResponse,
  ReviewStatus,
  UpdateProductPayload,
  UploadedImage,
} from '../types/api';

// Categories
export function getAdminCategories(): Promise<Category[]> {
  return apiGet<Category[]>('/api/v1/admin/categories');
}

export function createCategory(payload: { name: string; isActive?: boolean }): Promise<Category> {
  return apiPost<Category>('/api/v1/admin/categories', payload);
}

export function updateCategory(
  id: string,
  payload: { name?: string; isActive?: boolean },
): Promise<Category> {
  return apiPatch<Category>(`/api/v1/admin/categories/${id}`, payload);
}

export function deleteCategory(id: string): Promise<{ deleted: boolean }> {
  return apiDelete<{ deleted: boolean }>(`/api/v1/admin/categories/${id}`);
}

// Uploads
export function uploadProductImage(file: File): Promise<UploadedImage> {
  return apiUploadFile<UploadedImage>('/api/v1/uploads/products', file);
}

// Products
export interface AdminProductQueryParams {
  q?: string;
  categoryId?: string;
  productType?: ProductType | '';
  isActive?: 'true' | 'false' | '';
  page?: number;
  limit?: number;
}

export function getAdminProducts(
  params: AdminProductQueryParams = {},
): Promise<{ items: AdminProductListItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    q: params.q?.trim() || undefined,
    categoryId: params.categoryId || undefined,
    productType: params.productType || undefined,
    isActive: params.isActive === 'true' || params.isActive === 'false' ? params.isActive : undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<AdminProductListItem>(`/api/v1/admin/products${qs}`);
}

export function getAdminProductDetail(id: string): Promise<AdminProductDetail> {
  return apiGet<AdminProductDetail>(`/api/v1/admin/products/${id}`);
}

export function createProduct(payload: CreateProductPayload): Promise<AdminProductDetail> {
  return apiPost<AdminProductDetail>('/api/v1/admin/products', payload);
}

export function updateProduct(
  id: string,
  payload: UpdateProductPayload,
): Promise<AdminProductDetail> {
  return apiPatch<AdminProductDetail>(`/api/v1/admin/products/${id}`, payload);
}

export function adjustProductStock(id: string, delta: number): Promise<AdminProductDetail> {
  return apiPatch<AdminProductDetail>(`/api/v1/admin/products/${id}/stock`, { delta });
}

// Orders
export interface AdminOrderQueryParams {
  orderStatus?: OrderStatus | '';
  paymentStatus?: PaymentStatus | '';
  paymentMethod?: PaymentMethod | '';
  page?: number;
  limit?: number;
}

export function getAdminOrders(
  params: AdminOrderQueryParams = {},
): Promise<{ items: OrderListItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    orderStatus: params.orderStatus || undefined,
    paymentStatus: params.paymentStatus || undefined,
    paymentMethod: params.paymentMethod || undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<OrderListItem>(`/api/v1/admin/orders${qs}`);
}

export function getAdminOrderDetail(id: string): Promise<OrderDetail> {
  return apiGet<OrderDetail>(`/api/v1/admin/orders/${id}`);
}

export function updateAdminOrderStatus(
  id: string,
  payload: { status: OrderStatus; cancelReason?: string },
): Promise<OrderDetail> {
  return apiPatch<OrderDetail>(`/api/v1/admin/orders/${id}/status`, payload);
}

export function confirmOrderRefund(id: string): Promise<OrderDetail> {
  return apiPatch<OrderDetail>(`/api/v1/admin/orders/${id}/confirm-refund`);
}

// Reviews
export interface AdminReviewQueryParams {
  status?: ReviewStatus | '';
  productId?: string;
  page?: number;
  limit?: number;
}

export function getAdminReviews(
  params: AdminReviewQueryParams = {},
): Promise<{ items: AdminReviewListItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    status: params.status || undefined,
    productId: params.productId?.trim() || undefined,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<AdminReviewListItem>(`/api/v1/admin/reviews${qs}`);
}

export function updateAdminReviewStatus(
  id: string,
  status: ReviewStatus,
): Promise<ReviewResponse> {
  return apiPatch<ReviewResponse>(`/api/v1/admin/reviews/${id}/status`, { status });
}
