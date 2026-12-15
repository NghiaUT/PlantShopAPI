import { PaginationMeta } from '../interceptors/transform-response.interceptor';

/**
 * Tạo pagination meta dựa trên total, page, limit được truyền vào
 * @param total
 * @param page
 * @param limit
 * @returns PaginationMeta
 */
export function createPaginationMeta(total: number, page: number, limit: number): PaginationMeta {
  return {
    page,
    limit,
    totalItems: total,
    totalPages: Math.ceil(total / limit),
  };
}
