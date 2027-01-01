import { apiGet, apiPost, buildQueryString } from '../lib/api-client';
import type { RegisterResponse, VnpayReturnResponse } from '../types/api';

export interface RegisterAccountPayload {
  email: string;
  password: string;
  fullName: string;
}

export async function registerAccount(
  payload: RegisterAccountPayload,
): Promise<RegisterResponse> {
  return apiPost<RegisterResponse>('/api/v1/auth/register', payload, { auth: false });
}

export async function requestVerifyEmail(): Promise<{ sent: boolean }> {
  return apiPost<{ sent: boolean }>('/api/v1/auth/verify-email/request');
}

export async function verifyEmailToken(token: string): Promise<{ verified: boolean }> {
  const qs = buildQueryString({ token });
  return apiGet<{ verified: boolean }>(`/api/v1/auth/verify-email${qs}`, { auth: false });
}

export async function verifyVnpayReturn(search: string): Promise<VnpayReturnResponse> {
  const normalizedSearch = search
    ? search.startsWith('?')
      ? search
      : `?${search}`
    : '';
  return apiGet<VnpayReturnResponse>(`/api/v1/payments/vnpay-return${normalizedSearch}`, {
    auth: false,
  });
}
