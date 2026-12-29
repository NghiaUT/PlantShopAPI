import { type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AGENT_TOKEN_RAW_PREFIX } from '../../modules/agent-tokens/agent-tokens.constants';
import { AgentTokensService } from '../../modules/agent-tokens/agent-tokens.service';
import { ERROR_CODES } from '../constants/error-codes';
import { type AuthenticatedRequest } from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AppException } from '../exceptions/app.exception';
import { JwtAuthGuard } from './jwt-auth.guard';

/**
 * Global Guard xác thực kép (Dual Auth: JWT stateless | Scoped Agent PAT `ps_pat_...`)
 * thay thế vị trí toàn cục của `JwtAuthGuard` trong `AppModule` (`T-403`, `FR-030`, `NFR-016`, `ADR-015`).
 */
@Injectable()
export class DualAuthGuard extends JwtAuthGuard {
  constructor(
    reflector: Reflector,
    jwtService: JwtService,
    configService: ConfigService,
    private readonly agentTokensService: AgentTokensService,
  ) {
    super(reflector, jwtService, configService);
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest & { headers?: { authorization?: string } }>();

    const token = this.extractBearerToken(request.headers?.authorization);
    if (!token) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Access token không hợp lệ hoặc đã hết hạn',
      });
    }

    if (token.startsWith(AGENT_TOKEN_RAW_PREFIX)) {
      const authenticated = await this.agentTokensService.authenticatePat(token);
      request.user = authenticated.user;
      request.authContext = { type: 'PAT', token: authenticated.token };
      return true;
    }

    await this.verifyJwtToken(request, token);
    request.authContext = { type: 'JWT' };
    return true;
  }
}
