import 'dotenv/config';

/**
 * Runtime configuration for standalone `mcp-server/` (`T-407`, `NFR-016`, `ADR-017`).
 */
export interface McpEnvConfig {
  apiBaseUrl: string;
  frontendBaseUrl: string;
  mcpPort: number;
  guestRateLimitPerMinute: number;
}

const DEFAULT_API_BASE_URL = 'http://localhost:3000/api/v1';
const DEFAULT_FRONTEND_BASE_URL = 'http://localhost:5173';
const DEFAULT_MCP_PORT = 3001;
const DEFAULT_GUEST_RATE_LIMIT_PER_MINUTE = 30;

function normalizeBaseUrl(rawValue: string | undefined, fallback: string, varName: string): string {
  const trimmed = rawValue?.trim();
  const candidate = trimmed && trimmed.length > 0 ? trimmed : fallback;
  const normalized = candidate.replace(/\/+$/, '');

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Invalid ${varName}: "${candidate}" must be a valid HTTP/HTTPS URL.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid ${varName}: "${candidate}" must use http or https protocol.`);
  }

  return normalized;
}

function parsePositiveInt(
  rawValue: string | undefined,
  fallback: number,
  varName: string,
  max?: number,
): number {
  const trimmed = rawValue?.trim();
  if (!trimmed) {
    return fallback;
  }

  const parsed = Number(trimmed);
  if (!Number.isInteger(parsed) || parsed < 1 || (max !== undefined && parsed > max)) {
    throw new Error(
      `Invalid ${varName}: "${trimmed}" must be an integer >= 1${max !== undefined ? ` and <= ${max}` : ''}.`,
    );
  }

  return parsed;
}

/**
 * Loads and validates environment variables for `mcp-server/`.
 */
export function loadMcpEnv(env: NodeJS.ProcessEnv = process.env): McpEnvConfig {
  return {
    apiBaseUrl: normalizeBaseUrl(env.API_BASE_URL, DEFAULT_API_BASE_URL, 'API_BASE_URL'),
    frontendBaseUrl: normalizeBaseUrl(
      env.FRONTEND_BASE_URL,
      DEFAULT_FRONTEND_BASE_URL,
      'FRONTEND_BASE_URL',
    ),
    mcpPort: parsePositiveInt(env.MCP_PORT, DEFAULT_MCP_PORT, 'MCP_PORT', 65535),
    guestRateLimitPerMinute: parsePositiveInt(
      env.MCP_GUEST_RATE_LIMIT_PER_MINUTE,
      DEFAULT_GUEST_RATE_LIMIT_PER_MINUTE,
      'MCP_GUEST_RATE_LIMIT_PER_MINUTE',
    ),
  };
}
