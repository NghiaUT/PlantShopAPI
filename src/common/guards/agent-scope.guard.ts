import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES } from '../constants/error-codes';
import { AGENT_SCOPE_KEY, type AgentScopeValue } from '../decorators/agent-scope.decorator';
import { type AuthenticatedRequest } from '../decorators/current-user.decorator';
import { type AgentScope } from '../enums/database.enums';
import { AppException } from '../exceptions/app.exception';

/**
 * Global Guard kiểm soát phạm vi Agent PAT theo nguyên tắc Mặc định chặn (Default-Deny)
 * (`T-403`, `FR-030`, `BR-031`, `NFR-016`, `ADR-015`).
 *
 * Chạy sau `DualAuthGuard` và `AgentRateLimitGuard`, và trước `RolesGuard` trong `AppModule`:
 * - Khi request là `@Public()` hoặc `authContext.type === 'JWT'` → cho qua để `RolesGuard` xử lý.
 * - Khi `authContext.type === 'PAT'`, mọi route KHÔNG gắn `@AgentScope(...)` hoặc PAT thiếu
 *   scope yêu cầu đều bị từ chối với `403 AGENT_SCOPE_DENIED`.
 */
@Injectable()
export class AgentScopeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.authContext?.type !== 'PAT') {
      return true;
    }

    const requiredScope = this.reflector.getAllAndOverride<AgentScopeValue | undefined>(
      AGENT_SCOPE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredScope) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: 'Agent token không được phép truy cập endpoint này',
      });
    }

    if (!request.authContext.token.scopes.includes(requiredScope as AgentScope)) {
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.AGENT_SCOPE_DENIED,
        message: `Agent token thiếu quyền scope "${requiredScope}"`,
      });
    }

    return true;
  }
}
