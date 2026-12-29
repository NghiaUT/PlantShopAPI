import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AGENT_TOKEN_DEFAULT_RATE_LIMIT_PER_MINUTE,
  AGENT_TOKEN_RATE_LIMIT_WINDOW_MS,
} from '../../modules/agent-tokens/agent-tokens.constants';
import { ERROR_CODES } from '../constants/error-codes';
import { type AuthenticatedRequest } from '../decorators/current-user.decorator';
import { AppException } from '../exceptions/app.exception';

/**
 * Global Guard giới hạn tần suất request theo từng Agent `tokenId` tại Core API
 * (`T-403`, `FR-030`, `NFR-016`, `ADR-015`).
 *
 * Áp dụng cho mọi request mang PAT (`authContext.type === 'PAT'`, kể cả gọi REST trực tiếp không qua MCP),
 * với ngưỡng `AGENT_TOKEN_RATE_LIMIT_PER_MINUTE` (mặc định `60 req/phút/tokenId`), vượt trả `429 TOO_MANY_REQUESTS`.
 * Request `@Public()` hoặc `JWT` đi qua không bị đếm.
 */
@Injectable()
export class AgentRateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, number[]>();
  private lastPruneAt: number | null = null;

  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (request.authContext?.type !== 'PAT') {
      return true;
    }

    const limit = this.resolveRateLimitPerMinute();
    const tokenId = request.authContext.token.id;
    const now = Date.now();
    const windowStart = now - AGENT_TOKEN_RATE_LIMIT_WINDOW_MS;

    this.pruneExpiredBucketsIfNeeded(now, windowStart);

    const existing = this.buckets.get(tokenId) ?? [];
    const activeTimestamps = existing.filter((timestamp) => timestamp > windowStart);

    if (activeTimestamps.length >= limit) {
      this.buckets.set(tokenId, activeTimestamps);
      throw new AppException({
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        errorCode: ERROR_CODES.TOO_MANY_REQUESTS,
        message: 'Agent token đã vượt quá giới hạn tần suất yêu cầu mỗi phút',
      });
    }

    activeTimestamps.push(now);
    this.buckets.set(tokenId, activeTimestamps);
    return true;
  }

  private resolveRateLimitPerMinute(): number {
    const configured = this.configService.get<number>('AGENT_TOKEN_RATE_LIMIT_PER_MINUTE');
    if (typeof configured === 'number' && Number.isFinite(configured) && configured >= 1) {
      return Math.floor(configured);
    }
    return AGENT_TOKEN_DEFAULT_RATE_LIMIT_PER_MINUTE;
  }

  private pruneExpiredBucketsIfNeeded(now: number, windowStart: number): void {
    if (this.lastPruneAt === null || now < this.lastPruneAt) {
      this.lastPruneAt = now;
      return;
    }

    if (now - this.lastPruneAt < AGENT_TOKEN_RATE_LIMIT_WINDOW_MS) {
      return;
    }

    for (const [tokenId, timestamps] of this.buckets.entries()) {
      const active = timestamps.filter((timestamp) => timestamp > windowStart);
      if (active.length === 0) {
        this.buckets.delete(tokenId);
      } else {
        this.buckets.set(tokenId, active);
      }
    }

    this.lastPruneAt = now;
  }
}
