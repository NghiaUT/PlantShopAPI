import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
  Optional,
} from '@nestjs/common';
import { type Request, type Response } from 'express';
import { catchError, from, map, mergeMap, type Observable, of, throwError } from 'rxjs';
import {
  type AgentAuditRequestLike,
  AgentAuditService,
} from '../../modules/agent-audit/agent-audit.service';
import { AgentTokensService } from '../../modules/agent-tokens/agent-tokens.service';
import { isVnpayIpnPath } from '../decorators/bypass-envelope.decorator';

/**
 * Global Interceptor ghi nhật ký hoạt động của Agent PAT (`agent_audit_logs`) theo nguyên tắc
 * tinh gọn & fail-safe (`T-404`, `FR-030`, `NFR-018`, `architecture.md` §3.1).
 *
 * Phối hợp vòng đời với `AllExceptionsFilter`:
 * - `AgentAuditInterceptor` được đăng ký sau `TransformResponseInterceptor` trong `AppModule` (nằm sát
 *   Controller hơn) nên nhận trực tiếp payload thô từ Controller trên nhánh thành công và mọi lỗi ném ra
 *   từ Pipes/Controller/Service trên nhánh lỗi (`catchError`), rồi đánh dấu request đã audit để
 *   `AllExceptionsFilter` không ghi trùng.
 * - Các lỗi `401`/`403`/`429` ném ra sớm ở tầng Guards (`DualAuthGuard`, `AgentRateLimitGuard`,
 *   `AgentScopeGuard`, `RolesGuard`) sẽ đi thẳng xuống `AllExceptionsFilter` và được ghi audit tại đó.
 */
@Injectable()
export class AgentAuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AgentAuditInterceptor.name);

  constructor(
    private readonly agentAuditService: AgentAuditService,
    @Optional() private readonly agentTokensService?: AgentTokensService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler<unknown>): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & AgentAuditRequestLike>();
    const response = http.getResponse<Response>();

    const rawPath = request.path ?? request.originalUrl ?? request.url ?? '';
    if (isVnpayIpnPath(rawPath.split('?')[0] ?? '')) {
      return next.handle();
    }

    if (request.authContext?.type !== 'PAT') {
      return next.handle();
    }

    return next.handle().pipe(
      mergeMap((payload: unknown) => {
        this.touchTokenLastUsedAt(request);
        const statusCode = response.statusCode;
        const method = request.method ?? '';

        let shouldRecord: boolean;
        try {
          shouldRecord = this.agentAuditService.shouldAudit(method, statusCode);
        } catch (auditError: unknown) {
          this.logger.error(
            'Lỗi kiểm tra điều kiện ghi audit cho Agent PAT trên nhánh thành công',
            auditError instanceof Error ? auditError.stack : String(auditError),
          );
          return of(payload);
        }

        if (!shouldRecord) {
          return of(payload);
        }

        return from(this.safeRecordSuccess(request, statusCode, payload)).pipe(map(() => payload));
      }),
      catchError((error: unknown) => {
        this.touchTokenLastUsedAt(request);
        return from(this.safeRecordException(request, error)).pipe(
          mergeMap(() => throwError(() => error)),
        );
      }),
    );
  }

  private touchTokenLastUsedAt(request: AgentAuditRequestLike): void {
    if (request.authContext?.type !== 'PAT') {
      return;
    }
    this.agentTokensService?.touchLastUsedAtIfStale(
      request.authContext.token.id,
      request.authContext.token.lastUsedAt,
    );
  }

  private async safeRecordSuccess(
    request: AgentAuditRequestLike,
    statusCode: number,
    payload: unknown,
  ): Promise<void> {
    try {
      await this.agentAuditService.recordSuccessFromRequest(request, statusCode, payload);
    } catch (auditError: unknown) {
      this.logger.error(
        'Lỗi ghi audit cho Agent PAT trên nhánh thành công',
        auditError instanceof Error ? auditError.stack : String(auditError),
      );
    }
  }

  private async safeRecordException(request: AgentAuditRequestLike, error: unknown): Promise<void> {
    try {
      const errorInfo = this.agentAuditService.extractErrorInfo(error);
      await this.agentAuditService.recordExceptionFromRequest(request, {
        ...errorInfo,
        exception: error,
      });
    } catch (auditError: unknown) {
      this.logger.error(
        'Lỗi ghi audit cho Agent PAT trên nhánh lỗi',
        auditError instanceof Error ? auditError.stack : String(auditError),
      );
    }
  }
}
