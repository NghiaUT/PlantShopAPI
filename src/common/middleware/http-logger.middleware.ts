import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type NestMiddleware, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../decorators/current-user.decorator';

export const REQUEST_ID_HEADER = 'x-request-id';
export const REQUEST_ID_RESPONSE_HEADER = 'X-Request-Id';

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{8,128}$/;

/**
 * Danh sách query key nhạy cảm phải che trước khi ghi log URL
 * (vd: token xác thực email `GET /auth/verify-email?token=...`, chữ ký VNPay `vnp_SecureHash`).
 */
const SENSITIVE_QUERY_KEYS = new Set(['token', 'vnp_securehash']);

/**
 * Các prefix tài liệu tĩnh không cần ghi access log để tránh nhiễu.
 */
const IGNORED_LOG_PATH_PREFIXES = ['/docs'];

/**
 * Dữ liệu chia sẻ giữa `HttpLoggerMiddleware` và `AllExceptionsFilter` thông qua `res.locals`.
 */
export interface HttpResponseLocals {
  requestId?: string;
  errorCode?: string;
}

/**
 * Lấy `X-Request-Id` hợp lệ từ client/proxy (chống log injection) hoặc sinh UUID mới.
 */
export function resolveRequestId(headerValue: string | string[] | undefined): string {
  const candidate = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (REQUEST_ID_PATTERN.test(trimmed)) {
      return trimmed;
    }
  }
  return randomUUID();
}

/**
 * Che các query parameter nhạy cảm trong URL trước khi ghi log mà không ném lỗi với chuỗi encode hỏng.
 */
export function sanitizeRequestUrl(rawUrl: string): string {
  const queryIndex = rawUrl.indexOf('?');
  if (queryIndex === -1) {
    return rawUrl;
  }

  const path = rawUrl.slice(0, queryIndex);
  const queryString = rawUrl.slice(queryIndex + 1);
  if (!queryString) {
    return path;
  }

  const sanitizedParams = queryString.split('&').map((pair) => {
    if (!pair) {
      return pair;
    }

    const eqIndex = pair.indexOf('=');
    const rawKey = eqIndex === -1 ? pair : pair.slice(0, eqIndex);
    let decodedKey: string;
    try {
      decodedKey = decodeURIComponent(rawKey);
    } catch {
      decodedKey = rawKey;
    }

    if (SENSITIVE_QUERY_KEYS.has(decodedKey.toLowerCase())) {
      return `${rawKey}=[REDACTED]`;
    }

    return pair;
  });

  return `${path}?${sanitizedParams.join('&')}`;
}

function shouldSkipAccessLog(path: string): boolean {
  return IGNORED_LOG_PATH_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`),
  );
}

/**
 * HTTP Request Logger Middleware.
 *
 * - Gắn `X-Request-Id` lên response header và `res.locals.requestId` để đối chiếu với `AllExceptionsFilter`.
 * - Ghi nhận 100% request (kể cả lỗi 401/403/429 từ Guards, 404, `vnpay-ipn` và client aborted).
 * - Không log request body hay header nhạy cảm; tự động redact `token` và `vnp_SecureHash` trên query string.
 */
@Injectable()
export class HttpLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger(HttpLoggerMiddleware.name);

  constructor(@Optional() private readonly configService?: ConfigService) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    const locals = res.locals as HttpResponseLocals | undefined;

    if (locals) {
      locals.requestId = requestId;
    }
    res.setHeader(REQUEST_ID_RESPONSE_HEADER, requestId);

    const nodeEnv = this.configService?.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    if (nodeEnv === 'test' || shouldSkipAccessLog(req.path)) {
      next();
      return;
    }

    const startTime = process.hrtime.bigint();
    let logged = false;

    const writeLog = (aborted: boolean): void => {
      if (logged) {
        return;
      }
      logged = true;

      const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
      const statusCode = aborted ? 499 : res.statusCode;
      const url = sanitizeRequestUrl(req.originalUrl || req.url);
      const ip = req.ip ?? req.socket?.remoteAddress ?? '-';
      const userId = (req as Request & AuthenticatedRequest).user?.sub ?? 'anonymous';
      const errorCode = locals?.errorCode;

      const parts = [
        `[${requestId}]`,
        req.method,
        url,
        String(statusCode),
        `${durationMs.toFixed(1)}ms`,
        `ip=${ip}`,
        `user=${userId}`,
      ];

      if (errorCode) {
        parts.push(`errorCode=${errorCode}`);
      }
      if (aborted) {
        parts.push('aborted=true');
      }

      const message = parts.join(' ');
      if (aborted) {
        this.logger.warn(message);
      } else if (statusCode >= 500) {
        this.logger.error(message);
      } else if (statusCode >= 400) {
        this.logger.warn(message);
      } else {
        this.logger.log(message);
      }
    };

    res.on('finish', () => writeLog(false));
    res.on('close', () => {
      if (!res.writableFinished) {
        writeLog(true);
      }
    });

    next();
  }
}
