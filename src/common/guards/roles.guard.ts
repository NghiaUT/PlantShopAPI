import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../enums/database.enums';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { AuthenticatedRequest } from '../decorators/current-user.decorator';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';

/**
 * Global Guard kiểm tra phân quyền `@Roles(...)` (`T-106`, `FR-006`, `NFR-004`).
 * Chạy sau `JwtAuthGuard` trong `AppModule`.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;
    const user = context.switchToHttp().getRequest<AuthenticatedRequest>().user;
    if (!user)
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Chưa xác thực người dùng',
      });
    if (!requiredRoles.includes(user.role))
      throw new AppException({
        statusCode: HttpStatus.FORBIDDEN,
        errorCode: ERROR_CODES.FORBIDDEN,
        message: 'Bạn không có quyền truy cập tài nguyên này',
      });
    return true;
  }
}
