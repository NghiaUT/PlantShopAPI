/**
 * Các hằng số nghiệp vụ & ràng buộc validation cho `AgentTokensModule` và các Agent Guards
 * (`T-403`, `FR-029`, `FR-030`, `BR-029`, `BR-030`, `NFR-016`, `ADR-015`).
 */

export const AGENT_TOKEN_RAW_PREFIX = 'ps_pat_';
export const AGENT_TOKEN_RANDOM_BYTES = 32;
export const AGENT_TOKEN_DISPLAY_PREFIX_LENGTH = 15; // 'ps_pat_' (7) + 8 hex chars <= varchar(16)
export const AGENT_TOKEN_PREFIX_MAX_LENGTH = 16;
export const AGENT_TOKEN_HASH_LENGTH = 64;

export const AGENT_TOKEN_MAX_ACTIVE_PER_USER = 5;
export const AGENT_TOKEN_ALLOWED_EXPIRY_DAYS = [7, 30, 90] as const;
export type AgentTokenExpiryDays = (typeof AGENT_TOKEN_ALLOWED_EXPIRY_DAYS)[number];

export const AGENT_TOKEN_SCOPES_MIN = 1;
export const AGENT_TOKEN_SCOPES_MAX = 3;

export const AGENT_TOKEN_NAME_MAX_LENGTH = 100;
export const AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH = 2;
export const AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH = 100;
export const AGENT_TOKEN_PHONE_MAX_LENGTH = 20;
export const AGENT_TOKEN_ADDRESS_MIN_LENGTH = 5;
export const AGENT_TOKEN_ADDRESS_MAX_LENGTH = 500;
export const AGENT_SHIPPING_PHONE_REGEX = /^(0|\+84)(3|5|7|8|9)\d{8}$/;

export const AGENT_TOKEN_MIN_ORDERS_PER_DAY = 1;
export const AGENT_TOKEN_DEFAULT_MAX_ORDERS_PER_DAY = 3;
export const AGENT_TOKEN_HARD_MAX_ORDERS_PER_DAY = 10;
export const AGENT_TOKEN_MIN_ORDER_SUBTOTAL = 1_000;
export const AGENT_TOKEN_DEFAULT_MAX_ORDER_SUBTOTAL = 2_000_000;
export const AGENT_TOKEN_HARD_MAX_ORDER_SUBTOTAL = 5_000_000;

export const AGENT_TOKEN_MS_PER_DAY = 24 * 60 * 60 * 1000;

export const AGENT_TOKEN_DEFAULT_RATE_LIMIT_PER_MINUTE = 60;
export const AGENT_TOKEN_RATE_LIMIT_WINDOW_MS = 60_000;
export const AGENT_TOKEN_LAST_USED_UPDATE_INTERVAL_MS = 60_000;
