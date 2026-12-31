import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  MethodNotAllowedException,
  NotFoundException,
  PayloadTooLargeException,
  RequestMethod,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  MODULE_METADATA,
  PATH_METADATA,
} from '@nestjs/common/constants';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { getMetadataArgsStorage, type Repository } from 'typeorm';
import { AppModule } from '../../app.module';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { DEFAULT_LIMIT, DEFAULT_PAGE } from '../../common/constants/pagination.constants';
import { AGENT_SCOPE_KEY } from '../../common/decorators/agent-scope.decorator';
import {
  type AgentTokenAuthPayload,
  type JwtUserPayload,
} from '../../common/decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AgentScope, UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { AgentAuditInterceptor } from '../../common/interceptors/agent-audit.interceptor';
import { TransformResponseInterceptor } from '../../common/interceptors/transform-response.interceptor';
import { createGlobalValidationPipe } from '../../common/pipes/validation.pipe';
import { AgentTokensModule } from '../agent-tokens/agent-tokens.module';
import { AgentToken } from '../agent-tokens/entities/agent-token.entity';
import { User } from '../users/entities/user.entity';
import {
  AGENT_AUDIT_ERROR_CODE_MAX_LENGTH,
  AGENT_AUDIT_MCP_TOOL_MAX_LENGTH,
  AGENT_AUDIT_METHOD_MAX_LENGTH,
  AGENT_AUDIT_PATH_MAX_LENGTH,
  AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH,
  AGENT_AUDIT_SUMMARY_MAX_LENGTH,
  AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH,
  type AgentAuditActor,
  attachAgentAuditActor,
  getAgentAuditActor,
  isRequestAuditRecorded,
  markRequestAuditRecorded,
} from './agent-audit.constants';
import { AgentAuditController } from './agent-audit.controller';
import { AgentAuditModule } from './agent-audit.module';
import {
  type AgentAuditRequestLike,
  AgentAuditService,
  type RecordAgentAuditInput,
} from './agent-audit.service';
import { AgentAuditLogItemResponseDto } from './dto/agent-audit-log-response.dto';
import { AgentAuditLogsQueryDto } from './dto/agent-audit-logs-query.dto';
import { AgentAuditLog } from './entities/agent-audit-log.entity';

const USER_ID = '10000000-0000-4000-8000-000000000002';
const TOKEN_ID = '60000000-0000-4000-8000-000000000001';
const OTHER_TOKEN_ID = '60000000-0000-4000-8000-000000000099';
const LOG_ID_1 = '70000000-0000-4000-8000-000000000001';
const RESOURCE_ID_1 = '80000000-0000-4000-8000-000000000001';
const RESOURCE_ID_2 = '80000000-0000-4000-8000-000000000002';

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
  return appError;
}

function createPatToken(overrides: Partial<AgentTokenAuthPayload> = {}): AgentTokenAuthPayload {
  return {
    id: TOKEN_ID,
    userId: USER_ID,
    name: 'Cursor Assistant',
    tokenPrefix: 'ps_pat_9a1b2c3d',
    scopes: [AgentScope.READ, AgentScope.PLAN, AgentScope.ORDER],
    allowUsePoints: false,
    maxOrdersPerDay: 3,
    maxOrderSubtotal: 2_000_000,
    shippingReceiverName: 'Nguyen Van A',
    shippingPhone: '0912345678',
    shippingAddress: '123 Duong Lang, Dong Da, Ha Noi',
    expiresAt: new Date('2027-01-28T00:00:00.000Z'),
    ...overrides,
  };
}

function createMockAuditLog(overrides: Partial<AgentAuditLog> = {}): AgentAuditLog {
  const createdAt = new Date('2026-12-29T04:20:00.000Z');
  return {
    id: LOG_ID_1,
    userId: USER_ID,
    user: {} as User,
    tokenId: TOKEN_ID,
    token: null,
    tokenPrefix: 'ps_pat_9a1b2c3d',
    mcpTool: 'create_shopping_plan',
    method: 'POST',
    path: '/api/v1/shopping-plans',
    statusCode: 201,
    errorCode: null,
    resourceType: 'shopping_plan',
    resourceId: RESOURCE_ID_1,
    summary: 'POST /api/v1/shopping-plans -> 201',
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
}

function createServiceHarness() {
  const create = jest.fn((input: Partial<AgentAuditLog>) => ({ ...input }) as AgentAuditLog);
  const save = jest.fn((entity: AgentAuditLog) => Promise.resolve(entity));
  const findAndCount = jest.fn();
  const query = jest.fn().mockResolvedValue([]);
  const manager = {
    query,
    save,
    transaction: jest.fn(async (cb: (txManager: unknown) => Promise<unknown>) =>
      cb({ query, save }),
    ),
  };

  const repository = {
    create,
    save,
    findAndCount,
    manager,
  } as unknown as Repository<AgentAuditLog>;

  const service = new AgentAuditService(repository);

  return { service, create, save, findAndCount, query, manager };
}

/**
 * Stage 4.1 Unit Tests cho `AgentAuditModule` (`AgentAuditLog` entity, DTO, constants/helpers,
 * `AgentAuditService`, `AgentAuditController` và wiring `AppModule`)
 * (`T-404`, `FR-029`, `FR-030`, `NFR-018`, `docs/planning/test-plan.md` §2.5).
 */
describe('AgentAuditModule (T-404)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('AgentAuditLog entity metadata & agent-audit.constants helpers', () => {
    it('maps AgentAuditLog entity 1-1 to agent_audit_logs schema (userId NOT NULL CASCADE, tokenId NULL SET NULL, exact varchar lengths, resourceId uuid NULL) (data-model.md §4.3)', () => {
      const storage = getMetadataArgsStorage();
      const table = storage.tables.find((t) => t.target === AgentAuditLog);
      expect(table?.name).toBe('agent_audit_logs');

      const columns = storage.columns.filter((c) => c.target === AgentAuditLog);
      const columnMap = new Map(columns.map((c) => [c.propertyName, c]));

      expect(columnMap.get('id')?.options.primary).toBe(true);

      expect(columnMap.get('userId')?.options.type).toBe('uuid');
      expect(columnMap.get('userId')?.options.nullable).not.toBe(true);

      expect(columnMap.get('tokenId')?.options.type).toBe('uuid');
      expect(columnMap.get('tokenId')?.options.nullable).toBe(true);

      expect(columnMap.get('tokenPrefix')?.options.type).toBe('varchar');
      expect(columnMap.get('tokenPrefix')?.options.length).toBe(
        AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH,
      );
      expect(columnMap.get('tokenPrefix')?.options.nullable).not.toBe(true);

      expect(columnMap.get('mcpTool')?.options.type).toBe('varchar');
      expect(columnMap.get('mcpTool')?.options.length).toBe(AGENT_AUDIT_MCP_TOOL_MAX_LENGTH);
      expect(columnMap.get('mcpTool')?.options.nullable).toBe(true);

      expect(columnMap.get('method')?.options.type).toBe('varchar');
      expect(columnMap.get('method')?.options.length).toBe(AGENT_AUDIT_METHOD_MAX_LENGTH);
      expect(columnMap.get('method')?.options.nullable).not.toBe(true);

      expect(columnMap.get('path')?.options.type).toBe('varchar');
      expect(columnMap.get('path')?.options.length).toBe(AGENT_AUDIT_PATH_MAX_LENGTH);
      expect(columnMap.get('path')?.options.nullable).not.toBe(true);

      expect(columnMap.get('statusCode')?.options.type).toBe('integer');
      expect(columnMap.get('statusCode')?.options.nullable).not.toBe(true);

      expect(columnMap.get('errorCode')?.options.type).toBe('varchar');
      expect(columnMap.get('errorCode')?.options.length).toBe(AGENT_AUDIT_ERROR_CODE_MAX_LENGTH);
      expect(columnMap.get('errorCode')?.options.nullable).toBe(true);

      expect(columnMap.get('resourceType')?.options.type).toBe('varchar');
      expect(columnMap.get('resourceType')?.options.length).toBe(
        AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH,
      );
      expect(columnMap.get('resourceType')?.options.nullable).toBe(true);

      expect(columnMap.get('resourceId')?.options.type).toBe('uuid');
      expect(columnMap.get('resourceId')?.options.nullable).toBe(true);

      expect(columnMap.get('summary')?.options.type).toBe('varchar');
      expect(columnMap.get('summary')?.options.length).toBe(AGENT_AUDIT_SUMMARY_MAX_LENGTH);
      expect(columnMap.get('summary')?.options.nullable).toBe(true);

      expect(columnMap.get('createdAt')?.mode).toBe('createDate');
      expect(columnMap.get('createdAt')?.options.type).toBe('timestamptz');

      expect(columnMap.get('updatedAt')?.mode).toBe('updateDate');
      expect(columnMap.get('updatedAt')?.options.type).toBe('timestamptz');

      const relations = storage.relations.filter((r) => r.target === AgentAuditLog);
      const relationMap = new Map(relations.map((r) => [r.propertyName, r]));

      const userRelation = relationMap.get('user');
      expect(userRelation?.relationType).toBe('many-to-one');
      expect(userRelation?.options.onDelete).toBe('CASCADE');
      expect((userRelation?.type as () => unknown)()).toBe(User);

      const tokenRelation = relationMap.get('token');
      expect(tokenRelation?.relationType).toBe('many-to-one');
      expect(tokenRelation?.options.onDelete).toBe('SET NULL');
      expect(tokenRelation?.options.nullable).toBe(true);
      expect((tokenRelation?.type as () => unknown)()).toBe(AgentToken);

      const joinColumns = storage.joinColumns.filter((jc) => jc.target === AgentAuditLog);
      const joinColMap = new Map(joinColumns.map((jc) => [jc.propertyName, jc.name]));
      expect(joinColMap.get('user')).toBe('user_id');
      expect(joinColMap.get('token')).toBe('token_id');
    });

    it('attaches and retrieves internal AgentAuditActor on exceptions via WeakMap without mutating enumerable properties or JSON output (NFR-016, NFR-018)', () => {
      const error = new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
        message: 'Agent token không hợp lệ, đã bị thu hồi hoặc đã hết hạn',
      });
      const keysBefore = Object.keys(error);
      const responseBefore = JSON.stringify(error.getResponse());

      const actor: AgentAuditActor = {
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_9a1b2c3d',
      };
      attachAgentAuditActor(error, actor);

      expect(getAgentAuditActor(error)).toEqual(actor);
      expect(Object.keys(error)).toEqual(keysBefore);
      expect(JSON.stringify(error.getResponse())).toBe(responseBefore);
      expect(JSON.stringify(error.getResponse())).not.toContain(USER_ID);
      expect(JSON.stringify(error.getResponse())).not.toContain(TOKEN_ID);

      expect(getAgentAuditActor(new Error('unattached'))).toBeUndefined();
      expect(getAgentAuditActor(null)).toBeUndefined();
      expect(getAgentAuditActor(undefined)).toBeUndefined();
      expect(getAgentAuditActor('raw-string')).toBeUndefined();
      expect(getAgentAuditActor(401)).toBeUndefined();
    });

    it('tracks audited request instances via WeakSet to prevent double-logging between AgentAuditInterceptor and AllExceptionsFilter (NFR-018)', () => {
      const req1 = { method: 'POST', path: '/api/v1/orders' };
      const req2 = { method: 'POST', path: '/api/v1/orders' };

      expect(isRequestAuditRecorded(req1)).toBe(false);
      expect(isRequestAuditRecorded(req2)).toBe(false);

      markRequestAuditRecorded(req1);

      expect(isRequestAuditRecorded(req1)).toBe(true);
      expect(isRequestAuditRecorded(req2)).toBe(false);
    });
  });

  describe('AgentAuditLogsQueryDto & Response DTO validation', () => {
    const validationPipe = createGlobalValidationPipe();

    it('accepts default pagination without tokenId and accepts valid UUID tokenId (FR-029)', async () => {
      const defaultDto = (await validationPipe.transform(
        {},
        { type: 'query', metatype: AgentAuditLogsQueryDto },
      )) as AgentAuditLogsQueryDto;
      expect(defaultDto.page).toBe(DEFAULT_PAGE);
      expect(defaultDto.limit).toBe(DEFAULT_LIMIT);
      expect(defaultDto.tokenId).toBeUndefined();

      const filteredDto = (await validationPipe.transform(
        { page: '2', limit: '50', tokenId: TOKEN_ID },
        { type: 'query', metatype: AgentAuditLogsQueryDto },
      )) as AgentAuditLogsQueryDto;
      expect(filteredDto.page).toBe(2);
      expect(filteredDto.limit).toBe(50);
      expect(filteredDto.tokenId).toBe(TOKEN_ID);
    });

    it.each([
      { label: 'non-UUID tokenId', payload: { tokenId: 'not-a-uuid' } },
      { label: 'empty tokenId', payload: { tokenId: '' } },
      { label: 'page below 1', payload: { page: '0' } },
      { label: 'page above 100000', payload: { page: '100001' } },
      { label: 'limit below 1', payload: { limit: '0' } },
      { label: 'limit above 100', payload: { limit: '101' } },
      { label: 'unknown query field (forbidNonWhitelisted)', payload: { userId: USER_ID } },
    ])(
      'rejects $label with 400 VALIDATION_ERROR (NFR-003)',
      async ({ payload }: { payload: Record<string, unknown> }) => {
        await expectAppError(
          () =>
            validationPipe.transform(payload, { type: 'query', metatype: AgentAuditLogsQueryDto }),
          HttpStatus.BAD_REQUEST,
          ERROR_CODES.VALIDATION_ERROR,
        );
      },
    );

    it('documents exact 12 response fields via Swagger metadata on AgentAuditLogItemResponseDto (without userId or tokenHash)', () => {
      const swaggerFields = Reflect.getMetadata(
        'swagger/apiModelPropertiesArray',
        AgentAuditLogItemResponseDto.prototype,
      ) as string[];
      const normalizedFields = swaggerFields.map((field) => field.replace(/^:/, '')).sort();

      expect(normalizedFields).toEqual([
        'createdAt',
        'errorCode',
        'id',
        'mcpTool',
        'method',
        'path',
        'resourceId',
        'resourceType',
        'statusCode',
        'summary',
        'tokenId',
        'tokenPrefix',
      ]);
    });
  });

  describe('AgentAuditService pure helpers (shouldAudit, sanitizeMcpTool, resolveActor, extractErrorInfo)', () => {
    const { service } = createServiceHarness();

    it.each([
      { method: 'POST', statusCode: 201 },
      { method: 'POST', statusCode: 200 },
      { method: 'POST', statusCode: 400 },
      { method: 'POST', statusCode: 409 },
      { method: 'POST', statusCode: 500 },
      { method: 'PATCH', statusCode: 200 },
      { method: 'PATCH', statusCode: 404 },
      { method: 'DELETE', statusCode: 200 },
      { method: 'DELETE', statusCode: 404 },
      { method: ' post ', statusCode: 201 },
      { method: 'patch', statusCode: 200 },
      { method: 'delete', statusCode: 200 },
      { method: 'GET', statusCode: 401 },
      { method: 'GET', statusCode: 403 },
      { method: 'GET', statusCode: 429 },
      { method: 'HEAD', statusCode: 403 },
      { method: 'OPTIONS', statusCode: 429 },
      { method: '', statusCode: 401 },
    ])(
      'shouldAudit($method, $statusCode) returns true (FR-030, NFR-018)',
      ({ method, statusCode }) => {
        expect(service.shouldAudit(method, statusCode)).toBe(true);
      },
    );

    it.each([
      { method: 'GET', statusCode: 200 },
      { method: 'GET', statusCode: 204 },
      { method: 'GET', statusCode: 304 },
      { method: 'GET', statusCode: 400 },
      { method: 'GET', statusCode: 404 },
      { method: 'GET', statusCode: 409 },
      { method: 'GET', statusCode: 500 },
      { method: 'GET', statusCode: 503 },
      { method: 'HEAD', statusCode: 200 },
      { method: 'OPTIONS', statusCode: 204 },
      { method: 'PUT', statusCode: 200 },
      { method: '', statusCode: 200 },
    ])('shouldAudit($method, $statusCode) returns false (NFR-018)', ({ method, statusCode }) => {
      expect(service.shouldAudit(method, statusCode)).toBe(false);
    });

    it.each([
      { label: 'undefined header', raw: undefined, expected: null },
      { label: 'empty string', raw: '', expected: null },
      { label: 'whitespace only', raw: '   \t  ', expected: null },
      { label: 'only ASCII control chars', raw: '\x00\x07\r\n\x1f\x7f', expected: null },
      { label: 'empty array', raw: [] as string[], expected: null },
      {
        label: 'trimmed valid tool name',
        raw: '  create_shopping_plan  ',
        expected: 'create_shopping_plan',
      },
      {
        label: 'strips ASCII control chars including DEL',
        raw: 'place\r\n_cod\x00_order\x1f\x7f',
        expected: 'place_cod_order',
      },
      {
        label: 'takes first element when header is string[]',
        raw: ['  log_care_action ', 'ignored_tool'],
        expected: 'log_care_action',
      },
      {
        label: 'truncates values longer than 100 chars',
        raw: `  ${'t'.repeat(130)}  `,
        expected: 't'.repeat(AGENT_AUDIT_MCP_TOOL_MAX_LENGTH),
      },
    ])('sanitizeMcpTool handles $label (NFR-018)', ({ raw, expected }) => {
      expect(service.sanitizeMcpTool(raw)).toBe(expected);
    });

    it('resolveActor returns PAT actor from request.authContext, falls back to exception actor for rejected identifiable PAT, and returns null for JWT/public/unknown PAT (FR-030, NFR-018)', () => {
      const patToken = createPatToken();
      const patReq: AgentAuditRequestLike = {
        authContext: { type: 'PAT', token: patToken },
      };
      const patActor = service.resolveActor(patReq);
      expect(patActor).toEqual({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_9a1b2c3d',
      });
      expect(patActor).not.toHaveProperty('tokenHash');

      const attachedError = new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_AGENT_TOKEN,
        message: 'Revoked token',
      });
      attachAgentAuditActor(attachedError, {
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_9a1b2c3d',
      });

      // JWT must NEVER fall back to an exception actor
      expect(service.resolveActor({ authContext: { type: 'JWT' } }, attachedError)).toBeNull();
      // Public / unauthenticated request with attached PAT rejection actor resolves that actor
      expect(service.resolveActor({}, attachedError)).toEqual({
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: 'ps_pat_9a1b2c3d',
      });
      // Unknown PAT (no attached actor) or no exception returns null
      expect(service.resolveActor({}, new Error('unknown'))).toBeNull();
      expect(service.resolveActor({})).toBeNull();
    });

    it('shouldAuditException checks dedupe state, actor resolvability, and shouldAudit rules', () => {
      const patReq: AgentAuditRequestLike = {
        method: 'GET',
        authContext: { type: 'PAT', token: createPatToken() },
      };
      const forbiddenErr = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
      });

      expect(service.shouldAuditException(patReq, 403, forbiddenErr)).toBe(true);
      expect(service.shouldAuditException(patReq, 404, new NotFoundException())).toBe(false);
      expect(
        service.shouldAuditException(
          { authContext: { type: 'PAT', token: createPatToken() } },
          500,
          new Error('x'),
        ),
      ).toBe(false);
      expect(
        service.shouldAuditException(
          { method: 'POST', authContext: { type: 'JWT' } },
          403,
          forbiddenErr,
        ),
      ).toBe(false);

      markRequestAuditRecorded(patReq);
      expect(service.shouldAuditException(patReq, 403, forbiddenErr)).toBe(false);
    });

    it.each([
      {
        label: 'AppException (AGENT_SCOPE_DENIED)',
        exception: new AppException({
          statusCode: HttpStatus.FORBIDDEN,
          errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
          message: 'Thiếu scope order',
        }),
        expected: {
          statusCode: 403,
          errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
          message: 'Thiếu scope order',
        },
      },
      {
        label: 'BadRequestException with string message',
        exception: new BadRequestException('Invalid payload'),
        expected: {
          statusCode: 400,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Invalid payload',
        },
      },
      {
        label: 'HttpException 400 with raw string response',
        exception: new HttpException('Raw bad request', HttpStatus.BAD_REQUEST),
        expected: {
          statusCode: 400,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Raw bad request',
        },
      },
      {
        label: 'BadRequestException with array message falls back to defaultMessage',
        exception: new BadRequestException(['field required']),
        expected: {
          statusCode: 400,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Dữ liệu đầu vào không hợp lệ',
        },
      },
      {
        label: 'UnauthorizedException 401',
        exception: new UnauthorizedException(),
        expected: {
          statusCode: 401,
          errorCode: ERROR_CODES.UNAUTHORIZED,
          message: 'Chưa xác thực hoặc phiên đăng nhập không hợp lệ',
        },
      },
      {
        label: 'ForbiddenException 403',
        exception: new ForbiddenException(),
        expected: {
          statusCode: 403,
          errorCode: ERROR_CODES.FORBIDDEN,
          message: 'Bạn không có quyền truy cập tài nguyên này',
        },
      },
      {
        label: 'NotFoundException 404',
        exception: new NotFoundException(),
        expected: {
          statusCode: 404,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: 'Không tìm thấy tài nguyên',
        },
      },
      {
        label: 'PayloadTooLargeException 413 maps to 400 FILE_TOO_LARGE',
        exception: new PayloadTooLargeException(),
        expected: {
          statusCode: 400,
          errorCode: ERROR_CODES.FILE_TOO_LARGE,
          message: 'Kích thước tệp vượt quá giới hạn cho phép',
        },
      },
      {
        label: 'HttpException 429 maps to TOO_MANY_REQUESTS',
        exception: new HttpException('Too Many Requests', HttpStatus.TOO_MANY_REQUESTS),
        expected: {
          statusCode: 429,
          errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
          message: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
        },
      },
      {
        label: 'Unmapped 4xx (MethodNotAllowedException 405) with message',
        exception: new MethodNotAllowedException('Method not allowed'),
        expected: {
          statusCode: 405,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Method not allowed',
        },
      },
      {
        label: 'Unmapped 4xx (ConflictException 409) without string message uses fallback',
        exception: new ConflictException({ message: ['conflict'] }),
        expected: {
          statusCode: 409,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Yêu cầu không hợp lệ',
        },
      },
      {
        label: 'ServiceUnavailableException 503 preserves extracted message',
        exception: new ServiceUnavailableException('Database down'),
        expected: {
          statusCode: 503,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Database down',
        },
      },
      {
        label: 'ServiceUnavailableException 503 without string message uses default',
        exception: new ServiceUnavailableException({ message: ['down'] }),
        expected: {
          statusCode: 503,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Dịch vụ tạm thời không khả dụng',
        },
      },
      {
        label: 'InternalServerErrorException 500 masks message',
        exception: new InternalServerErrorException('Sensitive stack info'),
        expected: {
          statusCode: 500,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Lỗi hệ thống nội bộ',
        },
      },
      {
        label: 'Non-4xx/5xx HttpException defaults to 500 INTERNAL_SERVER_ERROR',
        exception: new HttpException('Redirect', HttpStatus.FOUND),
        expected: {
          statusCode: 500,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Lỗi hệ thống nội bộ',
        },
      },
      {
        label: 'Unexpected Error defaults to 500 INTERNAL_SERVER_ERROR',
        exception: new Error('Unexpected failure'),
        expected: {
          statusCode: 500,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Lỗi hệ thống nội bộ',
        },
      },
      {
        label: 'Non-Error unknown thrown value defaults to 500 INTERNAL_SERVER_ERROR',
        exception: 'fatal-string',
        expected: {
          statusCode: 500,
          errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
          message: 'Lỗi hệ thống nội bộ',
        },
      },
    ])(
      'extractErrorInfo maps $label consistently with AllExceptionsFilter',
      ({ exception, expected }) => {
        expect(service.extractErrorInfo(exception)).toEqual(expected);
      },
    );
  });

  describe('AgentAuditService.record / recordSuccessFromRequest / recordExceptionFromRequest', () => {
    it('persists sanitized audit log with truncated bounded strings, strips query string/fragment from path, and validates UUID format for resourceId (sets null if non-UUID) (NFR-018)', async () => {
      const { service, create, save } = createServiceHarness();

      const input: RecordAgentAuditInput = {
        userId: USER_ID,
        tokenId: TOKEN_ID,
        tokenPrefix: `  ${'p'.repeat(30)}  `,
        mcpTool: `\r\n${'m'.repeat(120)}\x7f`,
        method: '  delete-extra-long  ',
        path: `api/v1/orders/${'x'.repeat(300)}?secret=1#frag`,
        statusCode: 400,
        errorCode: `  ${'E'.repeat(80)}  `,
        resourceType: `  ${'r'.repeat(70)}  `,
        resourceId: 'not-a-valid-uuid',
        summary: `  ${'s'.repeat(350)}  `,
      };

      await service.record(input);

      expect(create).toHaveBeenCalledTimes(1);
      const createdPayload = create.mock.calls[0][0];
      expect(createdPayload.userId).toBe(USER_ID);
      expect(createdPayload.tokenId).toBe(TOKEN_ID);
      expect(createdPayload.tokenPrefix).toBe('p'.repeat(AGENT_AUDIT_TOKEN_PREFIX_MAX_LENGTH));
      expect(createdPayload.mcpTool).toBe('m'.repeat(AGENT_AUDIT_MCP_TOOL_MAX_LENGTH));
      expect(createdPayload.method).toBe('DELETE-EXT');
      expect(createdPayload.path?.startsWith('/api/v1/orders/')).toBe(true);
      expect(createdPayload.path).toHaveLength(AGENT_AUDIT_PATH_MAX_LENGTH);
      expect(createdPayload.path).not.toContain('?secret=1');
      expect(createdPayload.path).not.toContain('#frag');
      expect(createdPayload.statusCode).toBe(400);
      expect(createdPayload.errorCode).toBe('E'.repeat(AGENT_AUDIT_ERROR_CODE_MAX_LENGTH));
      expect(createdPayload.resourceType).toBe('r'.repeat(AGENT_AUDIT_RESOURCE_TYPE_MAX_LENGTH));
      expect(createdPayload.resourceId).toBeNull();
      expect(createdPayload.summary).toBe('s'.repeat(AGENT_AUDIT_SUMMARY_MAX_LENGTH));
      expect(save).toHaveBeenCalledWith(createdPayload);

      // Whitespace-only nullable strings & empty path normalize to null / '/' and valid UUID is preserved
      await service.record({
        userId: USER_ID,
        tokenId: null,
        tokenPrefix: 'ps_pat_9a1b2c3d',
        mcpTool: null,
        method: 'POST',
        path: '   ?onlyQuery=1',
        statusCode: 201,
        errorCode: '   ',
        resourceType: '\t\n',
        resourceId: `  ${RESOURCE_ID_1}  `,
        summary: null,
      });

      const secondPayload = create.mock.calls[1][0];
      expect(secondPayload.path).toBe('/');
      expect(secondPayload.mcpTool).toBeNull();
      expect(secondPayload.errorCode).toBeNull();
      expect(secondPayload.resourceType).toBeNull();
      expect(secondPayload.resourceId).toBe(RESOURCE_ID_1);
      expect(secondPayload.summary).toBeNull();
    });

    it.each([
      {
        label: 'POST /api/v1/orders with id in response payload',
        request: {
          method: 'POST',
          path: '/api/v1/orders',
          headers: { 'x-mcp-tool': 'place_cod_order_from_plan' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 201,
        payload: { id: RESOURCE_ID_1, orderCode: 'PS-20261229-0001' },
        expected: {
          mcpTool: 'place_cod_order_from_plan',
          path: '/api/v1/orders',
          resourceType: 'order',
          resourceId: RESOURCE_ID_1,
          summary: 'POST /api/v1/orders -> 201',
        },
      },
      {
        label: 'PATCH /api/v1/orders/:id/cancel with params.id and mixed-case X-MCP-Tool header',
        request: {
          method: 'PATCH',
          path: `/api/v1/orders/${RESOURCE_ID_1}/cancel`,
          params: { id: RESOURCE_ID_1 },
          headers: { 'X-MCP-Tool': 'cancel_agent_order' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 200,
        payload: { id: RESOURCE_ID_2 },
        expected: {
          mcpTool: 'cancel_agent_order',
          path: `/api/v1/orders/${RESOURCE_ID_1}/cancel`,
          resourceType: 'order',
          resourceId: RESOURCE_ID_1,
          summary: `PATCH /api/v1/orders/${RESOURCE_ID_1}/cancel -> 200`,
        },
      },
      {
        label: 'POST /api/v1/wishlists/:productId with params.productId',
        request: {
          method: 'POST',
          path: `/api/v1/wishlists/${RESOURCE_ID_1}`,
          params: { productId: RESOURCE_ID_1 },
          headers: { 'x-mcp-tool': 'manage_wishlist' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 200,
        payload: { productId: RESOURCE_ID_1, added: true },
        expected: {
          mcpTool: 'manage_wishlist',
          path: `/api/v1/wishlists/${RESOURCE_ID_1}`,
          resourceType: 'wishlist',
          resourceId: RESOURCE_ID_1,
          summary: `POST /api/v1/wishlists/${RESOURCE_ID_1} -> 200`,
        },
      },
      {
        label:
          'PATCH /api/v1/notifications/:id/read extracting UUID from URL segment when params absent',
        request: {
          method: 'PATCH',
          originalUrl: `/api/v1/notifications/${RESOURCE_ID_2}/read?source=mcp`,
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 200,
        payload: null,
        expected: {
          mcpTool: null,
          path: `/api/v1/notifications/${RESOURCE_ID_2}/read`,
          resourceType: 'notification',
          resourceId: RESOURCE_ID_2,
          summary: `PATCH /api/v1/notifications/${RESOURCE_ID_2}/read -> 200`,
        },
      },
      {
        label: 'POST /api/v1/shopping-plans with planId in response payload',
        request: {
          method: 'POST',
          url: '/api/v1/shopping-plans?draft=true',
          headers: { 'x-mcp-tool': 'create_shopping_plan' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 201,
        payload: { planId: RESOURCE_ID_1 },
        expected: {
          mcpTool: 'create_shopping_plan',
          path: '/api/v1/shopping-plans',
          resourceType: 'shopping_plan',
          resourceId: RESOURCE_ID_1,
          summary: 'POST /api/v1/shopping-plans -> 201',
        },
      },
      {
        label: 'POST /api/v1/care-plans with nested carePlan.id in response payload',
        request: {
          method: 'POST',
          path: '/api/v1/care-plans',
          headers: { 'x-mcp-tool': 'create_care_plan' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 201,
        payload: { carePlan: { id: RESOURCE_ID_2 } },
        expected: {
          mcpTool: 'create_care_plan',
          path: '/api/v1/care-plans',
          resourceType: 'care_plan',
          resourceId: RESOURCE_ID_2,
          summary: 'POST /api/v1/care-plans -> 201',
        },
      },
      {
        label:
          'POST /api/v1/admin/products/:id/stock strips /admin prefix and extracts product resource',
        request: {
          method: 'PATCH',
          path: `/api/v1/admin/products/${RESOURCE_ID_1}/stock`,
          params: { id: 'non-uuid-param' },
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 200,
        payload: ['array-payload-ignored'],
        expected: {
          mcpTool: null,
          path: `/api/v1/admin/products/${RESOURCE_ID_1}/stock`,
          resourceType: 'product',
          resourceId: RESOURCE_ID_1,
          summary: `PATCH /api/v1/admin/products/${RESOURCE_ID_1}/stock -> 200`,
        },
      },
      {
        label: 'Unknown route with no path fallback yields resourceType null and path /',
        request: {
          method: 'DELETE',
          authContext: { type: 'PAT' as const, token: createPatToken() },
        },
        statusCode: 200,
        payload: { id: 'not-a-uuid', nested: null },
        expected: {
          mcpTool: null,
          path: '/',
          resourceType: null,
          resourceId: null,
          summary: 'DELETE / -> 200',
        },
      },
    ])(
      'extracts resourceType and resourceId for $label',
      async ({ request, statusCode, payload, expected }) => {
        const { service, create, save } = createServiceHarness();

        await service.recordSuccessFromRequest(request, statusCode, payload);

        expect(save).toHaveBeenCalledTimes(1);
        const saved = create.mock.calls[0][0];
        expect(saved.userId).toBe(USER_ID);
        expect(saved.tokenId).toBe(TOKEN_ID);
        expect(saved.tokenPrefix).toBe('ps_pat_9a1b2c3d');
        expect(saved.errorCode).toBeNull();
        expect(saved.mcpTool).toBe(expected.mcpTool);
        expect(saved.path).toBe(expected.path);
        expect(saved.resourceType).toBe(expected.resourceType);
        expect(saved.resourceId).toBe(expected.resourceId);
        expect(saved.summary).toBe(expected.summary);
      },
    );

    it('catches and logs repository errors at ERROR level without throwing (fail-safe guarantee) (NFR-018)', async () => {
      const { service, save } = createServiceHarness();
      const loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

      save.mockRejectedValueOnce(new Error('DB connection lost'));
      await expect(
        service.record({
          userId: USER_ID,
          tokenId: TOKEN_ID,
          tokenPrefix: 'ps_pat_9a1b2c3d',
          mcpTool: 'place_cod_order_from_plan',
          method: 'POST',
          path: '/api/v1/orders',
          statusCode: 201,
          errorCode: null,
          resourceType: 'order',
          resourceId: RESOURCE_ID_1,
          summary: 'POST /api/v1/orders -> 201',
        }),
      ).resolves.toBeUndefined();

      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);

      save.mockRejectedValueOnce('non-error-db-failure');
      await expect(
        service.record({
          userId: USER_ID,
          tokenId: TOKEN_ID,
          tokenPrefix: 'ps_pat_9a1b2c3d',
          mcpTool: null,
          method: 'PATCH',
          path: '/api/v1/orders/123/cancel',
          statusCode: 403,
          errorCode: ERROR_CODES.AGENT_ORDER_CANCEL_FORBIDDEN,
          resourceType: 'order',
          resourceId: null,
          summary: null,
        }),
      ).resolves.toBeUndefined();

      expect(loggerErrorSpy).toHaveBeenCalledTimes(2);
    });

    it('skips GET 200, skips non-PAT requests, records exception logs (with & without errorCode), and deduplicates repeat calls on the same request instance (FR-030, NFR-018)', async () => {
      const { service, create, save } = createServiceHarness();

      // Skip PAT GET 200
      await service.recordSuccessFromRequest(
        {
          method: 'GET',
          path: '/api/v1/orders',
          authContext: { type: 'PAT', token: createPatToken() },
        },
        200,
      );
      // Skip JWT POST 201
      await service.recordSuccessFromRequest(
        {
          method: 'POST',
          path: '/api/v1/orders',
          authContext: { type: 'JWT' },
        },
        201,
      );
      // Skip PAT request with missing method on 200
      await service.recordSuccessFromRequest(
        {
          path: '/api/v1/orders',
          authContext: { type: 'PAT', token: createPatToken() },
        },
        200,
      );
      expect(save).not.toHaveBeenCalled();

      // Deduplicate repeat success calls on same request instance
      const postReq: AgentAuditRequestLike = {
        method: 'POST',
        path: '/api/v1/wishlists/80000000-0000-4000-8000-000000000001',
        authContext: { type: 'PAT', token: createPatToken() },
      };
      await service.recordSuccessFromRequest(postReq, 200);
      await service.recordSuccessFromRequest(postReq, 200);
      expect(save).toHaveBeenCalledTimes(1);

      // recordExceptionFromRequest: skip JWT, skip PAT GET 404, record PAT GET 403 once, deduplicate second call
      await service.recordExceptionFromRequest(
        { method: 'POST', path: '/api/v1/orders', authContext: { type: 'JWT' } },
        {
          statusCode: 403,
          errorCode: ERROR_CODES.FORBIDDEN,
          message: 'Forbidden',
          exception: new ForbiddenException(),
        },
      );
      await service.recordExceptionFromRequest(
        {
          method: 'GET',
          path: '/api/v1/orders/80000000-0000-4000-8000-000000000001',
          authContext: { type: 'PAT', token: createPatToken() },
        },
        {
          statusCode: 404,
          errorCode: ERROR_CODES.NOT_FOUND,
          message: 'Not found',
          exception: new NotFoundException(),
        },
      );
      expect(save).toHaveBeenCalledTimes(1);

      const deniedReq: AgentAuditRequestLike = {
        method: 'GET',
        path: '/api/v1/agent-tokens',
        headers: { 'x-mcp-tool': 'list_agent_tokens' },
        authContext: { type: 'PAT', token: createPatToken() },
      };
      const deniedErr = new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
      });
      await service.recordExceptionFromRequest(deniedReq, {
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
        exception: deniedErr,
      });
      await service.recordExceptionFromRequest(deniedReq, {
        statusCode: 403,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Denied',
        exception: deniedErr,
      });

      expect(save).toHaveBeenCalledTimes(2);
      const deniedSaved = create.mock.calls[1][0];
      expect(deniedSaved.resourceType).toBe('agent_token');
      expect(deniedSaved.statusCode).toBe(403);
      expect(deniedSaved.errorCode).toBe(ERROR_CODES.AGENT_SCOPE_DENIED);
      expect(deniedSaved.summary).toBe('GET /api/v1/agent-tokens -> 403 (AGENT_SCOPE_DENIED)');

      // Exception with errorCode: null formats summary without parenthesized errorCode
      const nullCodeReq: AgentAuditRequestLike = {
        method: 'POST',
        path: '/api/v1/reviews',
        authContext: { type: 'PAT', token: createPatToken() },
      };
      await service.recordExceptionFromRequest(nullCodeReq, {
        statusCode: 500,
        errorCode: null,
        message: 'Unknown',
        exception: new Error('Unknown'),
      });
      expect(save).toHaveBeenCalledTimes(3);
      const nullCodeSaved = create.mock.calls[2][0];
      expect(nullCodeSaved.resourceType).toBe('review');
      expect(nullCodeSaved.errorCode).toBeNull();
      expect(nullCodeSaved.summary).toBe('POST /api/v1/reviews -> 500');
    });
  });

  describe('AgentAuditService.findAllByUser', () => {
    it('queries user audit logs paginated (page, limit) ordered by createdAt DESC, id DESC and returns exact 12 response fields without userId/updatedAt (FR-029, api-specification.md §2.11 #45)', async () => {
      const { service, findAndCount } = createServiceHarness();
      const log = createMockAuditLog();
      findAndCount.mockResolvedValueOnce([[log], 25]);

      const result = await service.findAllByUser(USER_ID, { page: 2, limit: 10 });

      expect(findAndCount).toHaveBeenCalledWith({
        where: { userId: USER_ID },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: 10,
        take: 10,
      });
      expect(result.meta).toEqual({
        page: 2,
        limit: 10,
        totalItems: 25,
        totalPages: 3,
      });
      expect(result.data).toHaveLength(1);

      const item = result.data[0];
      expect(Object.keys(item).sort()).toEqual([
        'createdAt',
        'errorCode',
        'id',
        'mcpTool',
        'method',
        'path',
        'resourceId',
        'resourceType',
        'statusCode',
        'summary',
        'tokenId',
        'tokenPrefix',
      ]);
      expect(item).not.toHaveProperty('userId');
      expect(item).not.toHaveProperty('updatedAt');
      expect(item).not.toHaveProperty('tokenHash');
      expect(item).toEqual({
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
      });

      // Fallback defaults when page/limit omitted at runtime
      findAndCount.mockResolvedValueOnce([[], 0]);
      const emptyResult = await service.findAllByUser(USER_ID, {} as AgentAuditLogsQueryDto);
      expect(findAndCount).toHaveBeenLastCalledWith({
        where: { userId: USER_ID },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: 0,
        take: DEFAULT_LIMIT,
      });
      expect(emptyResult.meta).toEqual({
        page: DEFAULT_PAGE,
        limit: DEFAULT_LIMIT,
        totalItems: 0,
        totalPages: 0,
      });
    });

    it('filters by optional tokenId while strictly scoping to current userId (passing another user tokenId returns empty list) (FR-029, BR-036)', async () => {
      const { service, findAndCount } = createServiceHarness();
      findAndCount.mockResolvedValueOnce([[], 0]);

      const result = await service.findAllByUser(USER_ID, {
        page: 1,
        limit: 20,
        tokenId: OTHER_TOKEN_ID,
      });

      expect(findAndCount).toHaveBeenCalledWith({
        where: { userId: USER_ID, tokenId: OTHER_TOKEN_ID },
        order: { createdAt: 'DESC', id: 'DESC' },
        skip: 0,
        take: 20,
      });
      expect(result.data).toEqual([]);
      expect(result.meta.totalItems).toBe(0);
    });
  });

  describe('AgentAuditController & AppModule wiring', () => {
    it('declares @Controller("agent-tokens"), @Get("audit-logs"), @Roles(UserRole.CUSTOMER), Swagger metadata, and intentionally omits @AgentScope and ThrottlerGuard (FR-029, BR-031, NFR-002)', () => {
      expect(Reflect.getMetadata(PATH_METADATA, AgentAuditController)).toBe('agent-tokens');
      expect(Reflect.getMetadata(ROLES_KEY, AgentAuditController)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, AgentAuditController)).toBeUndefined();
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, AgentAuditController)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, AgentAuditController)).toBeUndefined();
      expect(Reflect.getMetadata('swagger/apiUseTags', AgentAuditController)).toEqual([
        'Agent Tokens',
      ]);
      expect(Reflect.getMetadata('swagger/apiSecurity', AgentAuditController)).toEqual([
        { bearer: [] },
      ]);

      const descriptor = Object.getOwnPropertyDescriptor(
        AgentAuditController.prototype,
        'findAuditLogs',
      );
      const handler = descriptor?.value as object;
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('audit-logs');
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(AGENT_SCOPE_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
      expect(Reflect.getMetadata('swagger/apiOperation', handler)).toBeDefined();
    });

    it('delegates findAuditLogs to AgentAuditService.findAllByUser with currentUser.sub and query (FR-029)', async () => {
      const expectedResponse = {
        data: [],
        meta: { page: 1, limit: 20, totalItems: 0, totalPages: 0 },
      };
      const findAllByUser = jest.fn().mockResolvedValue(expectedResponse);
      const controller = new AgentAuditController({
        findAllByUser,
      } as unknown as AgentAuditService);

      const currentUser: JwtUserPayload = {
        sub: USER_ID,
        email: 'customer@plantshop.vn',
        role: UserRole.CUSTOMER,
      };
      const query: AgentAuditLogsQueryDto = { page: 1, limit: 20, tokenId: TOKEN_ID };

      const result = await controller.findAuditLogs(currentUser, query);

      expect(findAllByUser).toHaveBeenCalledWith(USER_ID, query);
      expect(result).toBe(expectedResponse);
    });

    it('wires AgentAuditModule exports and registers AgentAuditModule before AgentTokensModule plus APP_INTERCEPTOR order [TransformResponseInterceptor, AgentAuditInterceptor] in AppModule', () => {
      const auditControllers = Reflect.getMetadata(
        MODULE_METADATA.CONTROLLERS,
        AgentAuditModule,
      ) as unknown[];
      const auditExports = Reflect.getMetadata(
        MODULE_METADATA.EXPORTS,
        AgentAuditModule,
      ) as unknown[];
      expect(auditControllers).toContain(AgentAuditController);
      expect(auditExports).toContain(AgentAuditService);

      const appImports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, AppModule) as unknown[];
      const auditIdx = appImports.indexOf(AgentAuditModule);
      const tokensIdx = appImports.indexOf(AgentTokensModule);
      expect(auditIdx).toBeGreaterThanOrEqual(0);
      expect(tokensIdx).toBeGreaterThanOrEqual(0);
      expect(auditIdx).toBeLessThan(tokensIdx);

      const appProviders = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AppModule) as Array<{
        provide?: unknown;
        useClass?: unknown;
      }>;
      const interceptors = appProviders
        .filter((provider) => provider.provide === APP_INTERCEPTOR)
        .map((provider) => provider.useClass);
      expect(interceptors).toEqual([TransformResponseInterceptor, AgentAuditInterceptor]);

      const filters = appProviders
        .filter((provider) => provider.provide === APP_FILTER)
        .map((provider) => provider.useClass);
      expect(filters).toContain(AllExceptionsFilter);
    });
  });
});
