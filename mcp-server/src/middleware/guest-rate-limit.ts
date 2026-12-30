import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface GuestRateLimitOptions {
  maxRequestsPerMinute: number;
  windowMs?: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const PRUNE_THRESHOLD = 1000;

function extractClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    const first = forwarded[0]?.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function pruneExpiredEntries(hitsByIp: Map<string, number[]>, windowStart: number): void {
  for (const [ip, timestamps] of hitsByIp.entries()) {
    const active = timestamps.filter((ts) => ts > windowStart);
    if (active.length === 0) {
      hitsByIp.delete(ip);
    } else {
      hitsByIp.set(ip, active);
    }
  }
}

/**
 * Creates an in-memory per-IP rate limiter for unauthenticated Guest `/mcp` requests (`T-407`, `NFR-016`).
 * Requests carrying an `Authorization` header bypass this limiter because `plantshop-api`
 * enforces per-token rate limiting (`AGENT_TOKEN_RATE_LIMIT_PER_MINUTE`, default 60/min).
 */
export function createGuestRateLimitMiddleware(options: GuestRateLimitOptions): RequestHandler {
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const maxRequests = options.maxRequestsPerMinute;
  const hitsByIp = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
      next();
      return;
    }

    const now = Date.now();
    const windowStart = now - windowMs;

    if (hitsByIp.size > PRUNE_THRESHOLD) {
      pruneExpiredEntries(hitsByIp, windowStart);
    }

    const clientIp = extractClientIp(req);
    const existing = hitsByIp.get(clientIp) ?? [];
    const active = existing.filter((ts) => ts > windowStart);

    if (active.length >= maxRequests) {
      const oldestActive = active[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - now) / 1000));
      hitsByIp.set(clientIp, active);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message:
            'Guest MCP rate limit exceeded (30 req/min/IP). Please wait before retrying or authenticate with a PlantShop Agent PAT.',
        },
      });
      return;
    }

    active.push(now);
    hitsByIp.set(clientIp, active);
    next();
  };
}
