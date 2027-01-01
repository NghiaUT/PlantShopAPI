import { apiGet, apiGetPaginated, apiPost, buildQueryString } from '../lib/api-client';
import type {
  CareLevel,
  Category,
  LightRequirement,
  PaginationMeta,
  ProductType,
  PublicProductDetail,
  PublicProductListItem,
  PublicReviewItem,
  RecommendedPlant,
} from '../types/api';

export type ProductSortOption = 'newest' | 'price_asc' | 'price_desc' | 'rating_desc';

export interface ProductsQueryParams {
  q?: string;
  categoryId?: string;
  productType?: ProductType;
  minPrice?: number;
  maxPrice?: number;
  lightRequirement?: LightRequirement;
  careLevel?: CareLevel;
  isPetFriendly?: boolean | 'true' | 'false' | '';
  sort?: ProductSortOption;
  page?: number;
  limit?: number;
}

export interface RecommendPlantsPayload {
  lightRequirement: LightRequirement;
  hasPets: boolean;
  wateringIntervalDays: number;
}

export async function getCategories(): Promise<Category[]> {
  return apiGet<Category[]>('/api/v1/categories', { auth: false });
}

export async function getProducts(
  params: ProductsQueryParams = {},
): Promise<{ items: PublicProductListItem[]; meta: PaginationMeta }> {
  let isPetFriendlyParam: 'true' | 'false' | undefined;
  if (params.isPetFriendly === true || params.isPetFriendly === 'true') {
    isPetFriendlyParam = 'true';
  } else if (params.isPetFriendly === false || params.isPetFriendly === 'false') {
    isPetFriendlyParam = 'false';
  }

  const qs = buildQueryString({
    q: params.q?.trim(),
    categoryId: params.categoryId,
    productType: params.productType,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    lightRequirement: params.lightRequirement,
    careLevel: params.careLevel,
    isPetFriendly: isPetFriendlyParam,
    sort: params.sort,
    page: params.page,
    limit: params.limit,
  });

  return apiGetPaginated<PublicProductListItem>(`/api/v1/products${qs}`, { auth: false });
}

export async function getProductDetail(id: string): Promise<PublicProductDetail> {
  return apiGet<PublicProductDetail>(`/api/v1/products/${id}`, { auth: false });
}

export async function recommendPlants(
  payload: RecommendPlantsPayload,
): Promise<RecommendedPlant[]> {
  return apiPost<RecommendedPlant[]>('/api/v1/products/recommend', payload, { auth: false });
}

export async function getProductReviews(
  productId: string,
  page = 1,
  limit = 10,
): Promise<{ items: PublicReviewItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({ page, limit });
  return apiGetPaginated<PublicReviewItem>(`/api/v1/products/${productId}/reviews${qs}`, {
    auth: false,
  });
}
