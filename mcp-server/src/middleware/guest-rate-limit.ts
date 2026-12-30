import type { NextFunction, Request, RequestHandler, Response } from 'express';

export interface GuestRateLimitOptions {
  maxRequestsPerMinute: number;
  windowMs?: number;
  maxAuthRequestsPerMinute?: number;
  maxTrackedIps?: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const PRUNE_THRESHOLD = 1000;
const DEFAULT_MAX_TRACKED_IPS = 10_000;
const PAT_PREFIX = 'ps_pat_';

function extractClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function isPatBearerHeader(authHeader: unknown): boolean {
  if (typeof authHeader !== 'string') {
    return false;
  }
  const parts = authHeader.trim().split(' ');
  return (
    parts.length === 2 &&
    parts[0] === 'Bearer' &&
    parts[1].startsWith(PAT_PREFIX) &&
    parts[1].length > PAT_PREFIX.length
  );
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

function recordHit(
  hitsByIp: Map<string, number[]>,
  clientIp: string,
  now: number,
  windowStart: number,
  windowMs: number,
  maxRequests: number,
  maxTrackedIps: number,
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  if (!hitsByIp.has(clientIp) && hitsByIp.size >= maxTrackedIps) {
    pruneExpiredEntries(hitsByIp, windowStart);
    if (hitsByIp.size >= maxTrackedIps) {
      const oldestIp = hitsByIp.keys().next().value;
      if (oldestIp !== undefined) {
        hitsByIp.delete(oldestIp);
      }
    }
  } else if (hitsByIp.size > PRUNE_THRESHOLD) {
    pruneExpiredEntries(hitsByIp, windowStart);
  }

  const existing = hitsByIp.get(clientIp) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= maxRequests) {
    const oldestActive = active[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - now) / 1000));
    hitsByIp.set(clientIp, active);
    return { allowed: false, retryAfterSeconds };
  }

  active.push(now);
  hitsByIp.set(clientIp, active);
  return { allowed: true };
}

/**
 * Creates an in-memory per-IP rate limiter for Guest `/mcp` requests (`T-407`, `NFR-016`).
 * Requests carrying a valid-format `Authorization: Bearer ps_pat_...` header bypass the strict
 * Guest IP bucket (since `plantshop-api` enforces per-token rate limiting), while still passing
 * through a higher per-IP safety-net bucket to prevent forged-token spam on `@Public()` tools.
 */
export function createGuestRateLimitMiddleware(options: GuestRateLimitOptions): RequestHandler {
  const windowMs = options.windowMs ?? DEFAULT_WINDOW_MS;
  const maxRequests = options.maxRequestsPerMinute;
  const maxAuthRequests = options.maxAuthRequestsPerMinute ?? Math.max(maxRequests * 4, 120);
  const maxTrackedIps = options.maxTrackedIps ?? DEFAULT_MAX_TRACKED_IPS;
  const hitsByIp = new Map<string, number[]>();
  const authHitsByIp = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const windowStart = now - windowMs;
    const clientIp = extractClientIp(req);

    if (isPatBearerHeader(req.headers.authorization)) {
      const authResult = recordHit(
        authHitsByIp,
        clientIp,
        now,
        windowStart,
        windowMs,
        maxAuthRequests,
        maxTrackedIps,
      );
      if (!authResult.allowed) {
        res.setHeader('Retry-After', String(authResult.retryAfterSeconds));
        res.status(429).json({
          error: {
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many MCP requests from this IP. Please slow down and retry later.',
          },
        });
        return;
      }
      next();
      return;
    }

    const guestResult = recordHit(
      hitsByIp,
      clientIp,
      now,
      windowStart,
      windowMs,
      maxRequests,
      maxTrackedIps,
    );

    if (!guestResult.allowed) {
      res.setHeader('Retry-After', String(guestResult.retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message:
            'Guest MCP rate limit exceeded (30 req/min/IP). Please wait before retrying or authenticate with a PlantShop Agent PAT.',
        },
      });
      return;
    }

    next();
  };
}
