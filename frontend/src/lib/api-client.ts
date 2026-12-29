import {
  ERROR_CODES,
  type ApiErrorResponse,
  type ApiPaginatedResponse,
  type ApiSuccessResponse,
  type HealthStatus,
  type PaginationMeta,
  type RefreshResponse,
} from '../types/api';

const ACCESS_TOKEN_KEY = 'plantshop_access_token';
const REFRESH_TOKEN_KEY = 'plantshop_refresh_token';
const REQUEST_TIMEOUT_MS = 10_000;

const RAW_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const AUTH_EXPIRED_EVENT = 'plantshop:auth-expired';
export const NOTIFICATIONS_UPDATED_EVENT = 'plantshop:notifications-updated';

export interface AuthExpiredDetail {
  errorCode?: string;
  message?: string;
}

export class ApiError extends Error {
  readonly statusCode: number;
  readonly errorCode: string;
  readonly details: ApiErrorResponse['details'];

  constructor(payload: ApiErrorResponse) {
    super(payload.message);
    this.name = 'ApiError';
    this.statusCode = payload.statusCode;
    this.errorCode = payload.errorCode;
    this.details = payload.details;
  }
}

export function getStoredTokens(): { accessToken: string | null; refreshToken: string | null } {
  return {
    accessToken: localStorage.getItem(ACCESS_TOKEN_KEY),
    refreshToken: localStorage.getItem(REFRESH_TOKEN_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string): void {
  localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
}

export function clearStoredTokens(): void {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

function buildUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return RAW_BASE_URL ? `${RAW_BASE_URL}${normalized}` : normalized;
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') {
      continue;
    }
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

export function resolveImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/uploads/')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.pathname.startsWith('/uploads/') && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return url;
  } catch {
    return url;
  }
}

interface FailedQueueItem {
  resolve: (token: string) => void;
  reject: (reason: Error) => void;
}

let isRefreshing = false;
let failedQueue: FailedQueueItem[] = [];

function processQueue(err: Error | null, token: string | null = null): void {
  failedQueue.forEach(({ resolve, reject }) => {
    if (err || !token) {
      reject(err ?? new Error('Không thể làm mới phiên đăng nhập'));
    } else {
      resolve(token);
    }
  });
  failedQueue = [];
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (timedOut) {
      throw new ApiError({
        statusCode: 408,
        errorCode: 'REQUEST_TIMEOUT',
        message: 'Yêu cầu quá thời gian chờ (10 giây), vui lòng thử lại.',
        details: null,
      });
    }
    throw err;
  } finally {
    window.clearTimeout(timerId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

async function refreshAccessToken(): Promise<string> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) {
    clearStoredTokens();
    throw new ApiError({
      statusCode: 401,
      errorCode: ERROR_CODES.INVALID_REFRESH_TOKEN,
      message: 'Phiên đăng nhập không hợp lệ.',
      details: null,
    });
  }

  const response = await fetchWithTimeout(buildUrl('/api/v1/auth/refresh'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    const apiErr = await parseErrorResponse(response);
    if (apiErr.statusCode === 400 || apiErr.statusCode === 401 || apiErr.statusCode === 403) {
      clearStoredTokens();
      window.dispatchEvent(
        new CustomEvent<AuthExpiredDetail>(AUTH_EXPIRED_EVENT, {
          detail: { errorCode: apiErr.errorCode, message: apiErr.message },
        }),
      );
    }
    throw apiErr;
  }

  const body = (await response.json()) as ApiSuccessResponse<RefreshResponse>;
  setStoredTokens(body.data.accessToken, body.data.refreshToken);
  return body.data.accessToken;
}

function shouldAttemptRefresh(path: string): boolean {
  const skipPaths = [
    '/api/v1/auth/login',
    '/api/v1/auth/register',
    '/api/v1/auth/refresh',
    '/api/v1/auth/google',
  ];
  return !skipPaths.some((skip) => path.startsWith(skip));
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const json = (await response.json()) as Partial<ApiErrorResponse>;
    return new ApiError({
      statusCode: json.statusCode ?? response.status,
      errorCode: json.errorCode ?? 'INTERNAL_SERVER_ERROR',
      message: json.message ?? `Yêu cầu thất bại (${response.status})`,
      details: json.details ?? null,
    });
  } catch {
    return new ApiError({
      statusCode: response.status,
      errorCode: 'INTERNAL_SERVER_ERROR',
      message: `Lỗi kết nối máy chủ (${response.status})`,
      details: null,
    });
  }
}

interface RequestOptions extends RequestInit {
  auth?: boolean;
}

async function requestRaw(
  path: string,
  options: RequestOptions = {},
  retried = false,
  overrideToken?: string,
): Promise<Response> {
  const { auth = true, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (auth) {
    const token = overrideToken ?? getStoredTokens().accessToken;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const response = await fetchWithTimeout(buildUrl(path), {
    ...rest,
    headers,
  });

  if (response.ok) {
    return response;
  }

  const apiError = await parseErrorResponse(response);

  if (
    response.status === 401 &&
    apiError.errorCode === ERROR_CODES.UNAUTHORIZED &&
    auth &&
    !retried &&
    shouldAttemptRefresh(path)
  ) {
    const { refreshToken } = getStoredTokens();
    if (!refreshToken) {
      throw apiError;
    }

    if (isRefreshing) {
      const nextToken = await new Promise<string>((resolve, reject) => {
        failedQueue.push({ resolve, reject });
      });
      return requestRaw(path, options, true, nextToken);
    }

    isRefreshing = true;
    try {
      const newAccessToken = await refreshAccessToken();
      processQueue(null, newAccessToken);
      return requestRaw(path, options, true, newAccessToken);
    } catch (refreshErr) {
      const normalizedErr =
        refreshErr instanceof Error ? refreshErr : new Error('Làm mới phiên thất bại');
      processQueue(normalizedErr, null);
      throw normalizedErr;
    } finally {
      isRefreshing = false;
    }
  }

  throw apiError;
}

export async function apiGet<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await requestRaw(path, { ...options, method: 'GET' });
  const json = (await response.json()) as ApiSuccessResponse<T>;
  return json.data;
}

export async function apiGetPaginated<T>(
  path: string,
  options?: RequestOptions,
): Promise<{ items: T[]; meta: PaginationMeta }> {
  const response = await requestRaw(path, { ...options, method: 'GET' });
  const json = (await response.json()) as ApiPaginatedResponse<T>;
  return { items: json.data, meta: json.meta };
}

export async function apiPost<T>(
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  const headers = new Headers(options?.headers);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await requestRaw(path, {
    ...options,
    method: 'POST',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json()) as ApiSuccessResponse<T>;
  return json.data;
}

export async function apiPatch<T>(
  path: string,
  body?: unknown,
  options?: RequestOptions,
): Promise<T> {
  const headers = new Headers(options?.headers);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await requestRaw(path, {
    ...options,
    method: 'PATCH',
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await response.json()) as ApiSuccessResponse<T>;
  return json.data;
}

export async function apiDelete<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await requestRaw(path, { ...options, method: 'DELETE' });
  const json = (await response.json()) as ApiSuccessResponse<T>;
  return json.data;
}

export async function apiUploadFile<T>(path: string, file: File): Promise<T> {
  const formData = new FormData();
  formData.append('file', file);
  const response = await requestRaw(path, {
    method: 'POST',
    body: formData,
    auth: true,
  });
  const json = (await response.json()) as ApiSuccessResponse<T>;
  return json.data;
}

export async function checkHealth(): Promise<HealthStatus> {
  const response = await fetchWithTimeout(buildUrl('/health'), {}, 5_000);
  if (!response.ok) {
    throw new Error(`Health check failed (${response.status})`);
  }
  const json = (await response.json()) as ApiSuccessResponse<HealthStatus> | HealthStatus;
  if ('data' in json && json.data) {
    return json.data;
  }
  return json as HealthStatus;
}
