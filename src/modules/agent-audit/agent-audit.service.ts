import { HttpException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ERROR_CODES, type ErrorCode } from '../../common/constants/error-codes';
import { DEFAULT_LIMIT, DEFAULT_PAGE } from '../../common/constants/pagination.constants';
import { type AuthContext } from '../../common/decorators/current-user.decorator';
import { AppException } from '../../common/exceptions/app.exception';
import { type PaginatedResponseData } from '../../common/interceptors/transform-response.interceptor';
import { createPaginationMeta } from '../../common/utils/create-pagination-meta.util';
import {
  AGENT_AUDIT_ERROR_CODE_MAX_LENGTH,
  AGENT_AUDIT_ERROR_STATUS_CODES,
  AGENT_AUDIT_MCP_TOOL_HEADER,
  AGENT_AUDIT_MCP_TOOL_MAX_LENGTH,
  AGENT_AUDIT_METHOD_MAX_LENGTH,
  AGENT_AUDIT_MUTATING_METHODS,
  AGENT_AUDIT_PATH_MAX_LENGTH,
  AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH,
  AGENT_AUDIT_SUMMARY_MAX_LENGTH,
  AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH,
  AGENT_AUDIT_UUID_REGEX,
  type AgentAuditActor,
  getAgentAuditActor,
  isRequestAuditRecorded,
  markRequestAuditRecorded,
} from './agent-audit.constants';
import { AgentAuditLogItemResponseDto } from './dto/agent-audit-log-response.dto';
import { AgentAuditLogsQueryDto } from './dto/agent-audit-logs-query.dto';
import { AgentAuditLog } from './entities/agent-audit-log.entity';

interface HttpStatusMapping {
  statusCode: number;
  errorCode: ErrorCode;
  defaultMessage: string;
}

const AUDIT_HTTP_STATUS_MAP: Record<number, HttpStatusMapping> = {
  400: {
    statusCode: 400,
    errorCode: ERROR_CODES.VALIDATION_ERROR,
    defaultMessage: 'Dữ liệu đầu vào không hợp lệ',
  },
  401: {
    statusCode: 401,
    errorCode: ERROR_CODES.UNAUTHORIZED,
    defaultMessage: 'Chưa xác thực hoặc phiên đăng nhập không hợp lệ',
  },
  403: {
    statusCode: 403,
    errorCode: ERROR_CODES.FORBIDDEN,
    defaultMessage: 'Bạn không có quyền truy cập tài nguyên này',
  },
  404: {
    statusCode: 404,
    errorCode: ERROR_CODES.NOT_FOUND,
    defaultMessage: 'Không tìm thấy tài nguyên',
  },
  413: {
    statusCode: 400,
    errorCode: ERROR_CODES.FILE_TOO_LARGE,
    defaultMessage: 'Kích thước tệp vượt quá giới hạn cho phép',
  },
  429: {
    statusCode: 429,
    errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
    defaultMessage: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  },
};

const ROUTE_RESOURCE_TYPE_MAP: Record<string, string> = {
  orders: 'order',
  wishlists: 'wishlist',
  notifications: 'notification',
  'shopping-plans': 'shopping_plan',
  'care-plans': 'care_plan',
  'agent-tokens': 'agent_token',
  reviews: 'review',
  products: 'product',
  categories: 'category',
  users: 'user',
  auth: 'auth',
  uploads: 'upload',
  payments: 'payment',
};

const RESOURCE_ID_PARAM_KEYS = [
  'id',
  'productId',
  'orderId',
  'planId',
  'carePlanId',
  'tokenId',
] as const;

const RESOURCE_ID_PAYLOAD_KEYS = [
  'id',
  'orderId',
  'productId',
  'planId',
  'carePlanId',
  'tokenId',
] as const;

const NESTED_RESOURCE_PAYLOAD_KEYS = ['carePlan', 'order', 'plan', 'log'] as const;

function stripAsciiControlChars(value: string): string {
  let result = '';
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code >= 0x20 && code !== 0x7f) {
      result += value[i];
    }
  }
  return result;
}

/**
 * Dữ liệu đầu vào đầy đủ để ghi một bản ghi `agent_audit_logs` (`T-404`, `FR-030`, `NFR-018`).
 */
export interface RecordAgentAuditInput {
  userId: string;
  tokenId: string | null;
  tokenPrefix: string;
  mcpTool: string | null;
  method: string;
  path: string;
  statusCode: number;
  errorCode: string | null;
  resourceType: string | null;
  resourceId: string | null;
  summary: string | null;
}

/**
 * Khung tối thiểu của HTTP Request mà `AgentAuditService` đọc để trích xuất ngữ cảnh audit
 * (tương thích cả Express `Request` lẫn mock object trong unit test).
 */
export interface AgentAuditRequestLike {
  method?: string;
  path?: string;
  originalUrl?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
  params?: Record<string, unknown>;
  authContext?: AuthContext;
}

/**
 * Thông tin lỗi đã chuẩn hóa dùng để ghi audit cho cả `AgentAuditInterceptor` và `AllExceptionsFilter`.
 */
export interface AgentAuditErrorInfo {
  statusCode: number;
  errorCode: string | null;
  message: string;
}

/**
 * Ngữ cảnh exception truyền từ `AllExceptionsFilter` hoặc `AgentAuditInterceptor` vào `AgentAuditService`.
 */
export interface RecordExceptionAuditContext extends AgentAuditErrorInfo {
  exception: unknown;
}

/**
 * Service quản lý ghi nhận fail-safe và truy vấn nhật ký hoạt động của Agent PAT (`agent_audit_logs`)
 * (`T-404`, `FR-029`, `FR-030`, `NFR-018`, `data-model.md` §4.3 Bảng 12).
 */
@Injectable()
export class AgentAuditService {
  private readonly logger = new Logger(AgentAuditService.name);

  constructor(
    @InjectRepository(AgentAuditLog)
    private readonly agentAuditLogRepository: Repository<AgentAuditLog>,
  ) {}

  /**
   * Truy vấn nhật ký thao tác đột biến và lỗi `401`/`403`/`429` của các Agent PAT thuộc user hiện tại
   * (`FR-029`, `api-specification.md` §2.11 #45).
   */
  async findAllByUser(
    userId: string,
    query: AgentAuditLogsQueryDto,
  ): Promise<PaginatedResponseData<AgentAuditLogItemResponseDto>> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = query.limit ?? DEFAULT_LIMIT;
    const skip = (page - 1) * limit;

    const where = query.tokenId ? { userId, tokenId: query.tokenId } : { userId };

    const [logs, total] = await this.agentAuditLogRepository.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip,
      take: limit,
    });

    return {
      data: logs.map((log) => this.toItemDto(log)),
      meta: createPaginationMeta(total, page, limit),
    };
  }

  /**
   * Quyết định request PAT có thuộc diện cần ghi `agent_audit_logs` hay không (`FR-030`, `NFR-018`):
   * - `true` nếu method đột biến (`POST`/`PATCH`/`DELETE`), HOẶC `statusCode` thuộc `{ 401, 403, 429 }`.
   * - `false` cho `GET` thành công (`200`) và các mã không thuộc 2 nhóm trên.
   */
  shouldAudit(method: string, statusCode: number): boolean {
    const normalizedMethod = method.trim().toUpperCase();
    return (
      AGENT_AUDIT_MUTATING_METHODS.has(normalizedMethod) ||
      AGENT_AUDIT_ERROR_STATUS_CODES.has(statusCode)
    );
  }

  /**
   * Trích xuất danh tính PAT (`userId`, `tokenId`, `tokenPrefix`) từ `request.authContext` (`type === 'PAT'`)
   * hoặc từ metadata gắn nội bộ trên exception (`getAgentAuditActor(exception)` khi `DualAuthGuard` từ chối
   * token đã thu hồi/hết hạn/ADMIN). Trả `null` với JWT, `@Public()`, hoặc PAT không nhận diện được `user_id`.
   */
  resolveActor(request: AgentAuditRequestLike, exception?: unknown): AgentAuditActor | null {
    if (request.authContext?.type === 'PAT') {
      const { token } = request.authContext;
      return {
        userId: token.userId,
        tokenId: token.id,
        tokenPrefix: token.tokenPrefix,
      };
    }

    if (request.authContext?.type === 'JWT') {
      return null;
    }

    if (exception !== undefined) {
      return getAgentAuditActor(exception) ?? null;
    }

    return null;
  }

  /**
   * Kiểm tra đồng bộ cho `AllExceptionsFilter`: trả `true` khi request chưa bị ghi audit trước đó,
   * xác định được PAT actor (`user_id`), và thỏa `shouldAudit(method, statusCode)`.
   */
  shouldAuditException(
    request: AgentAuditRequestLike,
    statusCode: number,
    exception: unknown,
  ): boolean {
    if (isRequestAuditRecorded(request)) {
      return false;
    }

    if (this.resolveActor(request, exception) === null) {
      return false;
    }

    return this.shouldAudit(request.method ?? '', statusCode);
  }

  /**
   * Làm sạch giá trị header tùy chọn `X-MCP-Tool` (`FR-030`, `NFR-018`):
   * lấy phần tử đầu nếu là mảng, bỏ ký tự điều khiển ASCII, `trim()`, rỗng -> `null`, cắt tối đa 100 ký tự.
   */
  sanitizeMcpTool(rawHeader: string | string[] | undefined): string | null {
    const candidate = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
    if (typeof candidate !== 'string') {
      return null;
    }

    const cleaned = stripAsciiControlChars(candidate).trim();
    if (cleaned.length === 0) {
      return null;
    }

    return cleaned.slice(0, AGENT_AUDIT_MCP_TOOL_MAX_LENGTH);
  }

  /**
   * Chuẩn hóa exception từ `AgentAuditInterceptor` thành `{ statusCode, errorCode, message }`
   * khớp quy tắc ánh xạ của `AllExceptionsFilter`.
   */
  extractErrorInfo(exception: unknown): AgentAuditErrorInfo {
    if (exception instanceof AppException) {
      return {
        statusCode: exception.getStatus(),
        errorCode: exception.errorCode,
        message: exception.message,
      };
    }

    if (exception instanceof HttpException) {
      const rawStatus = exception.getStatus();
      const extractedMessage = this.extractHttpExceptionMessage(exception);
      const mapped = AUDIT_HTTP_STATUS_MAP[rawStatus];

      if (mapped) {
        return {
          statusCode: mapped.statusCode,
          errorCode: mapped.errorCode,
          message: rawStatus === 400 && extractedMessage ? extractedMessage : mapped.defaultMessage,
        };
      }

      if (rawStatus >= 400 && rawStatus < 500) {
        return {
          statusCode: rawStatus,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: extractedMessage || 'Yêu cầu không hợp lệ',
        };
      }

      return {
        statusCode: rawStatus >= 500 ? rawStatus : 500,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message:
          rawStatus === 503
            ? extractedMessage || 'Dịch vụ tạm thời không khả dụng'
            : 'Lỗi hệ thống nội bộ',
      };
    }

    return {
      statusCode: 500,
      errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
      message: 'Lỗi hệ thống nội bộ',
    };
  }

  private isDeadlockError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }
    const candidate = error as { code?: unknown; driverError?: { code?: unknown } };
    return candidate.code === '40P01' || candidate.driverError?.code === '40P01';
  }

  /**
   * Ghi 1 bản ghi vào `agent_audit_logs` theo nguyên tắc **fail-safe** (`NFR-018`):
   * chuẩn hóa độ dài cột + kiểm tra UUID cho `resourceId`, retry khi gặp PostgreSQL deadlock (`40P01`)
   * do thứ tự `FOR KEY SHARE` FK lock trên `users`/`agent_tokens`, bọc `try/catch`, lỗi DB chỉ log `ERROR`
   * và TUYỆT ĐỐI KHÔNG ném lỗi làm hỏng request chính.
   */
  async record(input: RecordAgentAuditInput): Promise<void> {
    const entity = this.agentAuditLogRepository.create({
      userId: input.userId,
      tokenId: input.tokenId,
      tokenPrefix: this.truncateRequired(input.tokenPrefix, AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH),
      mcpTool: this.sanitizeMcpTool(input.mcpTool ?? undefined),
      method: this.truncateRequired(
        input.method.trim().toUpperCase(),
        AGENT_AUDIT_METHOD_MAX_LENGTH,
      ),
      path: this.truncateRequired(this.normalizePath(input.path), AGENT_AUDIT_PATH_MAX_LENGTH),
      statusCode: input.statusCode,
      errorCode: this.truncateNullable(input.errorCode, AGENT_AUDIT_ERROR_CODE_MAX_LENGTH),
      resourceType: this.truncateNullable(input.resourceType, AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH),
      resourceId: this.normalizeResourceId(input.resourceId),
      summary: this.truncateNullable(input.summary, AGENT_AUDIT_SUMMARY_MAX_LENGTH),
    });

    const maxAttempts = 4;
    const repoManager = this.agentAuditLogRepository.manager;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        if (typeof repoManager?.transaction === 'function') {
          await repoManager.transaction(async (txManager) => {
            if (input.tokenId) {
              // Khóa agent_tokens (FOR KEY SHARE) trước users để khớp thứ tự khóa với POST /orders (agent_tokens -> users),
              // tránh AB-BA deadlock khi PostgreSQL kiểm tra FK lúc INSERT INTO agent_audit_logs.
              await txManager.query('SELECT 1 FROM "agent_tokens" WHERE "id" = $1 FOR KEY SHARE', [
                input.tokenId,
              ]);
            }
            await txManager.save(entity);
          });
        } else {
          await this.agentAuditLogRepository.save(entity);
        }
        return;
      } catch (error: unknown) {
        if (this.isDeadlockError(error) && attempt < maxAttempts) {
          await new Promise<void>((resolve) => {
            setTimeout(resolve, 15 * attempt);
          });
          continue;
        }
        this.logger.error(
          `Không thể ghi agent_audit_logs cho ${input.method} ${input.path}`,
          error instanceof Error ? error.stack : String(error),
        );
        return;
      }
    }
  }

  /**
   * Ghi audit fail-safe cho response thành công từ `AgentAuditInterceptor`
   * (chỉ ghi mutating `POST`/`PATCH`/`DELETE` của PAT; bỏ qua `GET 200` và JWT).
   */
  async recordSuccessFromRequest(
    request: AgentAuditRequestLike,
    statusCode: number,
    responsePayload?: unknown,
  ): Promise<void> {
    if (isRequestAuditRecorded(request)) {
      return;
    }

    const actor = this.resolveActor(request);
    if (!actor) {
      return;
    }

    const normalizedMethod = (request.method ?? '').trim().toUpperCase();
    if (!this.shouldAudit(normalizedMethod, statusCode)) {
      return;
    }

    markRequestAuditRecorded(request);

    const normalizedPath = this.resolveRequestPath(request);
    const mcpTool = this.sanitizeMcpTool(this.extractMcpToolHeader(request.headers));
    const { resourceType, resourceId } = this.extractResourceContext(
      normalizedPath,
      request.params,
      responsePayload,
    );

    await this.record({
      userId: actor.userId,
      tokenId: actor.tokenId,
      tokenPrefix: actor.tokenPrefix,
      mcpTool,
      method: normalizedMethod,
      path: normalizedPath,
      statusCode,
      errorCode: null,
      resourceType,
      resourceId,
      summary: `${normalizedMethod} ${normalizedPath} -> ${statusCode}`,
    });
  }

  /**
   * Ghi audit fail-safe cho luồng lỗi (dùng chung cho `AgentAuditInterceptor` và `AllExceptionsFilter`,
   * tự động chống ghi trùng bằng `markRequestAuditRecorded` / `isRequestAuditRecorded`).
   */
  async recordExceptionFromRequest(
    request: AgentAuditRequestLike,
    context: RecordExceptionAuditContext,
  ): Promise<void> {
    if (isRequestAuditRecorded(request)) {
      return;
    }

    const actor = this.resolveActor(request, context.exception);
    if (!actor) {
      return;
    }

    const normalizedMethod = (request.method ?? '').trim().toUpperCase();
    if (!this.shouldAudit(normalizedMethod, context.statusCode)) {
      return;
    }

    markRequestAuditRecorded(request);

    const normalizedPath = this.resolveRequestPath(request);
    const mcpTool = this.sanitizeMcpTool(this.extractMcpToolHeader(request.headers));
    const { resourceType, resourceId } = this.extractResourceContext(
      normalizedPath,
      request.params,
    );
    const summary = context.errorCode
      ? `${normalizedMethod} ${normalizedPath} -> ${context.statusCode} (${context.errorCode})`
      : `${normalizedMethod} ${normalizedPath} -> ${context.statusCode}`;

    await this.record({
      userId: actor.userId,
      tokenId: actor.tokenId,
      tokenPrefix: actor.tokenPrefix,
      mcpTool,
      method: normalizedMethod,
      path: normalizedPath,
      statusCode: context.statusCode,
      errorCode: context.errorCode,
      resourceType,
      resourceId,
      summary,
    });
  }

  private toItemDto(log: AgentAuditLog): AgentAuditLogItemResponseDto {
    return {
      id: log.id,
      tokenId: log.tokenId,
      tokenPrefix: log.tokenPrefix,
      mcpTool: log.mcpTool,
      method: log.method,
      path: log.path,
      statusCode: log.statusCode,
      errorCode: log.errorCode,
      resourceType: log.resourceType,
      resourceId: log.resourceId,
      summary: log.summary,
      createdAt: log.createdAt,
    };
  }

  private extractHttpExceptionMessage(exception: HttpException): string | undefined {
    const response = exception.getResponse();
    if (typeof response === 'string') {
      return response;
    }
    if (typeof response === 'object' && response !== null) {
      const msg = (response as Record<string, unknown>).message;
      if (typeof msg === 'string') {
        return msg;
      }
    }
    return undefined;
  }

  private extractMcpToolHeader(
    headers: Record<string, string | string[] | undefined> | undefined,
  ): string | string[] | undefined {
    if (!headers) {
      return undefined;
    }

    if (AGENT_AUDIT_MCP_TOOL_HEADER in headers) {
      return headers[AGENT_AUDIT_MCP_TOOL_HEADER];
    }

    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === AGENT_AUDIT_MCP_TOOL_HEADER) {
        return value;
      }
    }

    return undefined;
  }

  private resolveRequestPath(request: AgentAuditRequestLike): string {
    const rawPath =
      (request.path && request.path.trim().length > 0 ? request.path : undefined) ??
      (request.originalUrl && request.originalUrl.trim().length > 0
        ? request.originalUrl
        : undefined) ??
      (request.url && request.url.trim().length > 0 ? request.url : undefined) ??
      '/';
    return this.normalizePath(rawPath);
  }

  private normalizePath(rawPath: string): string {
    const withoutQuery = rawPath.split('?')[0]?.split('#')[0] ?? '';
    const cleaned = stripAsciiControlChars(withoutQuery).trim();
    if (cleaned.length === 0) {
      return '/';
    }
    return cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  }

  private extractResourceContext(
    normalizedPath: string,
    params?: Record<string, unknown>,
    responsePayload?: unknown,
  ): { resourceType: string | null; resourceId: string | null } {
    const rawSegments = normalizedPath.split('/').filter((segment) => segment.length > 0);
    let segments = rawSegments;

    if (segments[0] === 'api' && segments[1] === 'v1') {
      segments = segments.slice(2);
    }

    if (segments[0] === 'admin') {
      segments = segments.slice(1);
    }

    const resourceSegment = segments[0]?.toLowerCase();
    const resourceType = resourceSegment
      ? (ROUTE_RESOURCE_TYPE_MAP[resourceSegment] ?? null)
      : null;

    const resourceId =
      this.extractResourceIdFromParams(params) ??
      this.extractResourceIdFromSegments(segments) ??
      this.extractResourceIdFromPayload(responsePayload);

    return { resourceType, resourceId };
  }

  private extractResourceIdFromParams(params?: Record<string, unknown>): string | null {
    if (!params) {
      return null;
    }

    for (const key of RESOURCE_ID_PARAM_KEYS) {
      const value = params[key];
      if (typeof value === 'string') {
        const normalized = this.normalizeResourceId(value);
        if (normalized) {
          return normalized;
        }
      }
    }

    return null;
  }

  private extractResourceIdFromSegments(segments: string[]): string | null {
    for (const segment of segments) {
      const normalized = this.normalizeResourceId(segment);
      if (normalized) {
        return normalized;
      }
    }
    return null;
  }

  private extractResourceIdFromPayload(payload: unknown): string | null {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return null;
    }

    const record = payload as Record<string, unknown>;
    for (const key of RESOURCE_ID_PAYLOAD_KEYS) {
      const value = record[key];
      if (typeof value === 'string') {
        const normalized = this.normalizeResourceId(value);
        if (normalized) {
          return normalized;
        }
      }
    }

    for (const nestedKey of NESTED_RESOURCE_PAYLOAD_KEYS) {
      const nested = record[nestedKey];
      if (typeof nested === 'object' && nested !== null && !Array.isArray(nested)) {
        const nestedId = (nested as Record<string, unknown>).id;
        if (typeof nestedId === 'string') {
          const normalized = this.normalizeResourceId(nestedId);
          if (normalized) {
            return normalized;
          }
        }
      }
    }

    return null;
  }

  private normalizeResourceId(value: string | null | undefined): string | null {
    if (typeof value !== 'string') {
      return null;
    }
    const trimmed = value.trim();
    return AGENT_AUDIT_UUID_REGEX.test(trimmed) ? trimmed : null;
  }

  private truncateRequired(value: string, maxLength: number): string {
    return stripAsciiControlChars(value).trim().slice(0, maxLength);
  }

  private truncateNullable(value: string | null | undefined, maxLength: number): string | null {
    if (typeof value !== 'string') {
      return null;
    }
    const cleaned = stripAsciiControlChars(value).trim();
    if (cleaned.length === 0) {
      return null;
    }
    return cleaned.slice(0, maxLength);
  }
}
