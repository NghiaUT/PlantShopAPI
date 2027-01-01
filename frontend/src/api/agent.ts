import {
  apiDelete,
  apiGet,
  apiGetPaginated,
  apiPatch,
  apiPost,
  buildQueryString,
} from '../lib/api-client';
import type {
  AgentAuditLog,
  AgentToken,
  CarePlan,
  CarePlanDetail,
  CreateAgentTokenPayload,
  CreateAgentTokenResponse,
  CreateCareLogPayload,
  CreateCareLogResponse,
  CreateCarePlanPayload,
  DeleteCarePlanResponse,
  DueCarePlanItem,
  PaginationMeta,
  RevokeAgentTokenResponse,
  ShoppingPlan,
  ShoppingPlanCheckoutPreview,
  ShoppingPlanListItem,
  ShoppingPlanStatus,
  UpdateCarePlanPayload,
} from '../types/api';

// ============================================================================
// Agent Tokens & Audit Logs (JWT-only, CUSTOMER)
// ============================================================================

export async function getAgentTokens(): Promise<AgentToken[]> {
  return apiGet<AgentToken[]>('/api/v1/agent-tokens');
}

export async function createAgentToken(
  payload: CreateAgentTokenPayload,
): Promise<CreateAgentTokenResponse> {
  return apiPost<CreateAgentTokenResponse>('/api/v1/agent-tokens', payload);
}

export async function revokeAgentToken(id: string): Promise<RevokeAgentTokenResponse> {
  return apiDelete<RevokeAgentTokenResponse>(`/api/v1/agent-tokens/${id}`);
}

export async function getAgentAuditLogs(
  params: {
    tokenId?: string;
    page?: number;
    limit?: number;
  } = {},
): Promise<{ items: AgentAuditLog[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    tokenId: params.tokenId,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<AgentAuditLog>(`/api/v1/agent-tokens/audit-logs${qs}`);
}

// ============================================================================
// Shopping Plans (CUSTOMER)
// ============================================================================

export async function getShoppingPlans(
  params: {
    status?: ShoppingPlanStatus;
    page?: number;
    limit?: number;
  } = {},
): Promise<{ items: ShoppingPlanListItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    status: params.status,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<ShoppingPlanListItem>(`/api/v1/shopping-plans${qs}`);
}

export async function getShoppingPlanDetail(id: string): Promise<ShoppingPlan> {
  return apiGet<ShoppingPlan>(`/api/v1/shopping-plans/${id}`);
}

export async function archiveShoppingPlan(id: string): Promise<ShoppingPlan> {
  return apiPatch<ShoppingPlan>(`/api/v1/shopping-plans/${id}/archive`);
}

export async function getShoppingPlanCheckoutPreview(
  id: string,
  usedPoints?: number,
): Promise<ShoppingPlanCheckoutPreview> {
  const qs = buildQueryString({ usedPoints });
  return apiGet<ShoppingPlanCheckoutPreview>(
    `/api/v1/shopping-plans/${id}/checkout-preview${qs}`,
  );
}

// ============================================================================
// Care Plans & Care Logs (CUSTOMER, Pull-based GMT+7)
// ============================================================================

export async function getCarePlans(
  params: {
    isActive?: boolean;
    page?: number;
    limit?: number;
  } = {},
): Promise<{ items: CarePlan[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    isActive: params.isActive,
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<CarePlan>(`/api/v1/care-plans${qs}`);
}

export async function getDueCarePlans(
  params: {
    page?: number;
    limit?: number;
  } = {},
): Promise<{ items: DueCarePlanItem[]; meta: PaginationMeta }> {
  const qs = buildQueryString({
    page: params.page,
    limit: params.limit,
  });
  return apiGetPaginated<DueCarePlanItem>(`/api/v1/care-plans/due${qs}`);
}

export async function getCarePlanDetail(id: string): Promise<CarePlanDetail> {
  return apiGet<CarePlanDetail>(`/api/v1/care-plans/${id}`);
}

export async function createCarePlan(payload: CreateCarePlanPayload): Promise<CarePlan> {
  return apiPost<CarePlan>('/api/v1/care-plans', payload);
}

export async function updateCarePlan(
  id: string,
  payload: UpdateCarePlanPayload,
): Promise<CarePlan> {
  return apiPatch<CarePlan>(`/api/v1/care-plans/${id}`, payload);
}

export async function deleteCarePlan(id: string): Promise<DeleteCarePlanResponse> {
  return apiDelete<DeleteCarePlanResponse>(`/api/v1/care-plans/${id}`);
}

export async function createCareLog(
  id: string,
  payload: CreateCareLogPayload,
): Promise<CreateCareLogResponse> {
  return apiPost<CreateCareLogResponse>(`/api/v1/care-plans/${id}/logs`, payload);
}
