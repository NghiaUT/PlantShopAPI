import {
  NOTIFICATIONS_UPDATED_EVENT,
  apiDelete,
  apiGetPaginated,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api-client';
import type {
  NotificationItem,
  PaginationMeta,
  WishlistItem,
} from '../types/api';

export async function getWishlists(
  page = 1,
  limit = 12,
): Promise<{ items: WishlistItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({ page, limit });
  return apiGetPaginated<WishlistItem>(`/api/v1/wishlists${qs}`);
}

export async function addWishlist(
  productId: string,
): Promise<{ added: boolean; productId: string }> {
  return apiPost<{ added: boolean; productId: string }>(`/api/v1/wishlists/${productId}`);
}

export async function removeWishlist(
  productId: string,
): Promise<{ removed: boolean; productId: string }> {
  return apiDelete<{ removed: boolean; productId: string }>(`/api/v1/wishlists/${productId}`);
}

export async function getNotifications(
  page = 1,
  limit = 15,
): Promise<{ items: NotificationItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({ page, limit });
  return apiGetPaginated<NotificationItem>(`/api/v1/notifications${qs}`);
}

export async function markNotificationRead(id: string): Promise<NotificationItem> {
  const updated = await apiPatch<NotificationItem>(`/api/v1/notifications/${id}/read`);
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT));
  return updated;
}
