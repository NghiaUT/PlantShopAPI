import type { paths } from '../generated/openapi';

export type OpenApiPaths = paths;

/**
 * Per-tool call context forwarded from MCP Server to `plantshop-api` (`FR-036`, `ADR-017`).
 */
export interface ApiRequestContext {
  authorization?: string;
  mcpTool: string;
}

/**
 * Options for REST calls executed by `PlantShopApiClient`.
 */
export interface ApiRequestOptions {
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
}

interface ApiSuccessEnvelope<T> {
  statusCode?: number;
  message?: string;
  success?: true;
  data: T;
  meta?: Record<string, unknown>;
}

interface ApiErrorPayload {
  code?: string;
  message?: string | string[];
  details?: unknown;
}

interface ApiErrorEnvelope {
  statusCode?: number;
  errorCode?: string;
  message?: string | string[];
  details?: unknown;
  success?: false;
  error?: ApiErrorPayload | string;
}

/**
 * Custom error thrown when `plantshop-api` returns a non-2xx response or network error.
 */
export class PlantShopApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: string | undefined,
    message: string,
    public readonly guidance: string,
    public readonly details?: unknown,
  ) {
    super(guidance);
    this.name = 'PlantShopApiError';
  }
}

function mapGuardrailErrorToMcpMessage(
  errorCode: string,
  message: string,
  normalizedFrontendBaseUrl: string,
): string | undefined {
  const agentHubUrl = `${normalizedFrontendBaseUrl}/agent-hub`;
  const ordersUrl = `${normalizedFrontendBaseUrl}/orders`;

  switch (errorCode) {
    case 'AGENT_PAYMENT_METHOD_NOT_ALLOWED':
      return `Agent PAT only supports Cash-on-Delivery (COD) orders [${errorCode}]: ${message}. For VNPay or other payment methods, use preview_plan_checkout to provide a handoffUrl so the user can complete checkout on the Web.`;
    case 'AGENT_ORDER_AMOUNT_EXCEEDED':
      return `Order subtotal exceeds the PAT maxOrderSubtotal limit [${errorCode}]: ${message}. Use preview_plan_checkout to provide a handoffUrl for manual Web checkout, or adjust the token limit at ${agentHubUrl}.`;
    case 'AGENT_DAILY_ORDER_LIMIT_EXCEEDED':
      return `Daily order limit (GMT+7) reached for this PAT [${errorCode}]: ${message}. Use preview_plan_checkout to provide a handoffUrl for manual Web checkout, or update limits at ${agentHubUrl}.`;
    case 'AGENT_POINTS_NOT_ALLOWED':
      return `This PAT does not allow redeeming Green Points [${errorCode}]: ${message}. Retry place_cod_order_from_plan without usedPoints (or usedPoints: 0), or use preview_plan_checkout to provide a handoffUrl for manual Web checkout.`;
    case 'AGENT_ORDER_CANCEL_FORBIDDEN':
      return `Agent PAT cannot cancel this order because it was not created by the current token [${errorCode}]: ${message}. Direct the user to cancel the order on the Web at ${ordersUrl} (or use preview_plan_checkout with handoffUrl for user-managed Web orders).`;
    default:
      return undefined;
  }
}

/**
 * Maps REST `AppException` codes and HTTP statuses to actionable LLM instructions (`FR-036`).
 */
export function mapApiErrorToMcpMessage(
  statusCode: number,
  errorCode: string | undefined,
  message: string,
  frontendBaseUrl: string,
  details?: unknown,
): string {
  const normalizedFrontendBaseUrl = frontendBaseUrl.replace(/\/+$/, '');
  const agentHubUrl = `${normalizedFrontendBaseUrl}/agent-hub`;

  if (statusCode === 401 || errorCode === 'UNAUTHORIZED' || errorCode === 'INVALID_AGENT_TOKEN') {
    return `Authentication required or invalid Agent Token (${errorCode ?? 'UNAUTHORIZED'}). Direct the user to ${agentHubUrl} to create or copy a Personal Access Token (ps_pat_...) and pass it in the Authorization Bearer header.`;
  }

  if (errorCode === 'AGENT_SCOPE_DENIED') {
    const detailsRecord =
      typeof details === 'object' && details !== null && !Array.isArray(details)
        ? (details as Record<string, unknown>)
        : undefined;
    const requiredScope =
      typeof detailsRecord?.requiredScope === 'string'
        ? ` (required scope: "${detailsRecord.requiredScope}")`
        : '';
    return `Agent token lacks permission${requiredScope} [${errorCode}]. Ask the user to create a new PAT with the required scope at ${agentHubUrl}, or use preview_plan_checkout to generate a handoffUrl for manual Web checkout.`;
  }

  if (errorCode === 'EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER') {
    return `Verified email is required before placing orders via an Agent PAT [${errorCode}]. Direct the user to verify their email and manage tokens at ${agentHubUrl}.`;
  }

  if (errorCode) {
    const guardrailMessage = mapGuardrailErrorToMcpMessage(
      errorCode,
      message,
      normalizedFrontendBaseUrl,
    );
    if (guardrailMessage) {
      return guardrailMessage;
    }
  }

  if (statusCode === 429 || errorCode === 'TOO_MANY_REQUESTS') {
    return `Rate limit exceeded [${errorCode ?? 'TOO_MANY_REQUESTS'}]: ${message}. Pause and do not retry in a tight loop.`;
  }

  if (statusCode === 403 || errorCode === 'FORBIDDEN') {
    return `Permission denied [${errorCode ?? 'FORBIDDEN'}]: ${message}. Check token permissions at ${agentHubUrl}.`;
  }

  return `[${errorCode ?? `HTTP_${statusCode}`}] ${message}`;
}

function normalizeErrorMessage(raw: string | string[] | undefined, fallback: string): string {
  if (Array.isArray(raw)) {
    return raw.join('; ') || fallback;
  }
  if (typeof raw === 'string' && raw.trim().length > 0) {
    return raw;
  }
  return fallback;
}

/**
 * Typed REST client communicating with `plantshop-api` (`T-407`, `FR-036`, `ADR-017`).
 */
export class PlantShopApiClient {
  private readonly normalizedApiBaseUrl: string;
  private readonly normalizedFrontendBaseUrl: string;

  constructor(apiBaseUrl: string, frontendBaseUrl: string) {
    this.normalizedApiBaseUrl = apiBaseUrl.replace(/\/+$/, '');
    this.normalizedFrontendBaseUrl = frontendBaseUrl.replace(/\/+$/, '');
  }

  /**
   * Executes an HTTP request against `plantshop-api`, forwarding `Authorization` and `X-MCP-Tool`.
   */
  async request<T>(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: string,
    context: ApiRequestContext,
    options?: ApiRequestOptions,
  ): Promise<T> {
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.normalizedApiBaseUrl}${normalizedPath}`);

    if (options?.query) {
      for (const [key, value] of Object.entries(options.query)) {
        if (value !== undefined) {
          url.searchParams.set(key, String(value));
        }
      }
    }

    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-MCP-Tool': context.mcpTool,
    };

    if (context.authorization && context.authorization.trim().length > 0) {
      headers.Authorization = context.authorization;
    }

    const hasBody = options?.body !== undefined;
    if (hasBody) {
      headers['Content-Type'] = 'application/json';
    }

    let response: globalThis.Response;
    try {
      response = await fetch(url.toString(), {
        method,
        headers,
        body: hasBody ? JSON.stringify(options.body) : undefined,
      });
    } catch (error) {
      const networkMessage =
        error instanceof Error ? error.message : 'Unable to reach PlantShop API';
      const guidance = mapApiErrorToMcpMessage(
        503,
        'API_UNREACHABLE',
        networkMessage,
        this.normalizedFrontendBaseUrl,
      );
      throw new PlantShopApiError(503, 'API_UNREACHABLE', networkMessage, guidance);
    }

    const rawText = await response.text();
    let parsed: ApiSuccessEnvelope<T> | ApiErrorEnvelope | undefined;
    if (rawText.length > 0) {
      try {
        parsed = JSON.parse(rawText) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
      } catch {
        parsed = undefined;
      }
    }

    if (!response.ok || (parsed && 'success' in parsed && parsed.success === false)) {
      const errorObj =
        parsed && 'error' in parsed && typeof parsed.error === 'object' && parsed.error !== null
          ? parsed.error
          : undefined;
      const errorCode =
        parsed && 'errorCode' in parsed && typeof parsed.errorCode === 'string'
          ? parsed.errorCode
          : errorObj?.code;
      const fallbackMessage =
        response.statusText || `Request failed with status ${response.status}`;
      const errorMessage = normalizeErrorMessage(
        errorObj?.message ??
          (parsed && 'message' in parsed ? parsed.message : undefined) ??
          (parsed && 'error' in parsed && typeof parsed.error === 'string'
            ? parsed.error
            : undefined),
        fallbackMessage,
      );
      const details =
        parsed && 'details' in parsed && parsed.details !== null && parsed.details !== undefined
          ? parsed.details
          : errorObj?.details;
      const guidance = mapApiErrorToMcpMessage(
        response.status,
        errorCode,
        errorMessage,
        this.normalizedFrontendBaseUrl,
        details,
      );
      throw new PlantShopApiError(response.status, errorCode, errorMessage, guidance, details);
    }

    if (parsed && 'data' in parsed) {
      if ('meta' in parsed && parsed.meta !== undefined && parsed.meta !== null) {
        return { data: parsed.data, meta: parsed.meta } as T;
      }
      return parsed.data;
    }

    return parsed as T;
  }

  getFrontendBaseUrl(): string {
    return this.normalizedFrontendBaseUrl;
  }
}
