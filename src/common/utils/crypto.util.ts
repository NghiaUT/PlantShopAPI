import { createHash, createHmac } from 'node:crypto';

/**
 * Băm chuỗi bằng SHA-256 và trả về dạng hex 64 ký tự (`NFR-005`).
 */
export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/**
 * Ký chuỗi dữ liệu bằng HMAC-SHA512 (hex lowercase) phục vụ ký & đối soát VNPay (`T-206`, `BR-018`, `BR-023`).
 */
export function hmacSha512Hex(secret: string, data: string): string {
  return createHmac('sha512', secret).update(data, 'utf-8').digest('hex');
}
