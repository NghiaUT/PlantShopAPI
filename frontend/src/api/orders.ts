import {
  apiGet,
  apiGetPaginated,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api-client';
import type {
  CreateOrderPayload,
  CreateOrderResponse,
  CreateReviewPayload,
  OrderDetail,
  OrderListItem,
  OrderStatus,
  PaginationMeta,
  ReviewResponse,
} from '../types/api';

export async function createOrder(payload: CreateOrderPayload): Promise<CreateOrderResponse> {
  return apiPost<CreateOrderResponse>('/api/v1/orders', payload);
}

export async function getCustomerOrders(params: {
  orderStatus?: OrderStatus;
  page?: number;
  limit?: number;
} = {}): Promise<{ items: OrderListItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    orderStatus: params.orderStatus,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<OrderListItem>(`/api/v1/orders${qs}`);
}

export async function getCustomerOrderDetail(id: string): Promise<OrderDetail> {
  return apiGet<OrderDetail>(`/api/v1/orders/${id}`);
}

export async function cancelCustomerOrder(
  id: string,
  cancelReason?: string,
): Promise<OrderDetail> {
  const trimmedReason = cancelReason?.trim();
  const body = trimmedReason ? { cancelReason: trimmedReason } : {};
  return apiPatch<OrderDetail>(`/api/v1/orders/${id}/cancel`, body);
}

export async function createReview(payload: CreateReviewPayload): Promise<ReviewResponse> {
  const sanitizedPayload: CreateReviewPayload = {
    orderItemId: payload.orderItemId,
    rating: payload.rating,
    ...(payload.tags && payload.tags.length > 0 ? { tags: payload.tags } : {}),
    ...(payload.comment?.trim() ? { comment: payload.comment.trim() } : {}),
  };
  return apiPost<ReviewResponse>('/api/v1/reviews', sanitizedPayload);
}
