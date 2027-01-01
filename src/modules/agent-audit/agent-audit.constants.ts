/**
 * Hằng số giới hạn cột DB, quy tắc lọc audit và helper theo dõi actor/dedupe không rò rỉ dữ liệu
 * cho `AgentAuditModule`, `AgentAuditInterceptor` & `AllExceptionsFilter`
 * (`T-404`, `FR-029`, `FR-030`, `NFR-018`, `data-model.md` §4.3 Bảng 12).
 */

export const AGENT_AUDIT_MCP_TOOL_HEADER = 'x-mcp-tool';

export const AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH = 16;
export const AGENT_AUDIT_MCP_TOOL_MAX_LENGTH = 100;
export const AGENT_AUDIT_METHOD_MAX_LENGTH = 10;
export const AGENT_AUDIT_PATH_MAX_LENGTH = 255;
export const AGENT_AUDIT_ERROR_CODE_MAX_LENGTH = 64;
export const AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH = 50;
export const AGENT_AUDIT_SUMMARY_MAX_LENGTH = 300;

/**
 * Các HTTP method đột biến luôn được ghi audit khi request đi bằng Agent PAT (`FR-030`, `NFR-018`).
 */
export const AGENT_AUDIT_MUTATING_METHODS: ReadonlySet<string> = new Set([
  'POST',
  'PATCH',
  'DELETE',
]);

/**
 * Các mã lỗi xác thực/phân quyền/hạn mức luôn được ghi audit (kể cả trên `GET`)
 * khi xác định được chủ sở hữu PAT (`user_id`) (`FR-030`, `NFR-018`).
 */
export const AGENT_AUDIT_ERROR_STATUS_CODES: ReadonlySet<number> = new Set([401, 403, 429]);

/**
 * Regex kiểm tra định dạng UUID trước khi gán vào cột `agent_audit_logs.resource_id` (`uuid NULL`)
 * để tránh lỗi PostgreSQL `22P02` khi param/payload không phải UUID hợp lệ.
 */
export const AGENT_AUDIT_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Danh tính chủ sở hữu PAT dùng cho bản ghi `agent_audit_logs` (`user_id NOT NULL`).
 * Không bao giờ chứa `tokenHash` hay raw token (`NFR-016`).
 */
export interface AgentAuditActor {
  userId: string;
  tokenId: string | null;
  tokenPrefix: string;
}

const EXCEPTION_AUDIT_ACTOR_MAP = new WeakMap<object, AgentAuditActor>();
const AUDITED_REQUEST_SET = new WeakSet<object>();

/**
 * Gắn nội bộ danh tính PAT (`userId`, `tokenId`, `tokenPrefix`) vào `AppException` khi
 * `AgentTokensService.authenticatePat` từ chối token đã xác định được trong DB (thu hồi / hết hạn / ADMIN),
 * giúp `AllExceptionsFilter` ghi được audit `401`/`403` mà không làm lộ metadata vào JSON response
 * và không set `request.user` / `request.authContext` (`T-404`, `FR-030`, `NFR-018`).
 */
export function attachAgentAuditActor(exception: object, actor: AgentAuditActor): void {
  EXCEPTION_AUDIT_ACTOR_MAP.set(exception, actor);
}

/**
 * Đọc danh tính PAT nội bộ gắn kèm exception (nếu có).
 */
export function getAgentAuditActor(exception: unknown): AgentAuditActor | undefined {
  if (typeof exception !== 'object' || exception === null) {
    return undefined;
  }
  return EXCEPTION_AUDIT_ACTOR_MAP.get(exception);
}

/**
 * Đánh dấu request hiện tại đã được xử lý ghi audit (chống ghi trùng 2 bản ghi giữa
 * `AgentAuditInterceptor` và `AllExceptionsFilter`).
 */
export function markRequestAuditRecorded(request: object): void {
  AUDITED_REQUEST_SET.add(request);
}

/**
 * Kiểm tra request hiện tại đã được ghi audit trước đó hay chưa.
 */
export function isRequestAuditRecorded(request: object): boolean {
  return AUDITED_REQUEST_SET.has(request);
}
