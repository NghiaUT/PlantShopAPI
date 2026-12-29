import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedRequest, JwtUserPayload } from '../decorators/current-user.decorator';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';
import { UserRole } from '../enums/database.enums';

/**
 * Global Guard xác thực JWT stateless (`T-106`, `FR-003`, `NFR-004`, `ADR-002`).
 * Không query DB trong Guard này
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    protected readonly reflector: Reflector,
    protected readonly jwtService: JwtService,
    protected readonly configService: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest & { headers?: { authorization?: string } }>();

    const token = this.extractBearerToken(request.headers?.authorization);
    if (!token)
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Access token không hợp lệ hoặc đã hết hạn',
      });

    return this.verifyJwtToken(request, token);
  }

  protected async verifyJwtToken(request: AuthenticatedRequest, token: string): Promise<boolean> {
    let payload: JwtUserPayload;
    const secret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    try {
      payload = await this.jwtService.verifyAsync<JwtUserPayload>(token, { secret });
    } catch {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Access token không hợp lệ hoặc đã hết hạn',
      });
    }
    const isValidPayload =
      typeof payload.sub === 'string' &&
      payload.sub.length > 0 &&
      typeof payload.email === 'string' &&
      Object.values(UserRole).includes(payload.role);

    if (!isValidPayload) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Access token không hợp lệ hoặc đã hết hạn',
      });
    }
    request.user = { sub: payload.sub, email: payload.email, role: payload.role };
    return true;
  }

  protected extractBearerToken(authHeader?: string): string | null {
    if (!authHeader) return null;
    const parts = authHeader.trim().split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer' || !parts[1]) {
      return null;
    }
    return parts[1];
  }
}
