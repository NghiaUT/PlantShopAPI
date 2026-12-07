import { SetMetadata } from '@nestjs/common';

/**
 * Metadata key đánh dấu route bỏ qua `TransformResponseInterceptor`.
 */
export const BYPASS_ENVELOPE_KEY = 'bypassEnvelope';

/**
 * Decorator đánh dấu endpoint trả raw JSON thay vì bọc trong Unified Response Envelope
 * (dùng cho `GET /api/v1/payments/vnpay-ipn` ở Phase 2).
 */
export function BypassEnvelope(): MethodDecorator & ClassDecorator {
  return SetMetadata(BYPASS_ENVELOPE_KEY, true);
}
