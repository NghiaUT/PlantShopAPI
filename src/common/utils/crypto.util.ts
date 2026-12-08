import { createHash } from 'node:crypto';

/**
 * Băm chuỗi bằng SHA-256 và trả về dạng hex 64 ký tự (`NFR-005`).
 * (Ở Phase 2 sẽ bổ sung thêm helper HMAC-SHA512 cho VNPay tại file này.)
 */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
