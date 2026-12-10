import { type AllowedImageExtension } from '../uploads.constants';

/**
 * Kiểm tra magic bytes của buffer ảnh để xác định định dạng hợp lệ (`T-109`, `FR-011`, `NFR-007`, `ADR-011`).
 * Tuyệt đối không tin phần mở rộng tên file hoặc `Content-Type` header từ client.
 */
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function detectAllowedImageExtension(buffer: Buffer): AllowedImageExtension | null {
  if (!buffer || buffer.length < 3) {
    return null;
  }
  if (buffer.subarray(0, 3).equals(JPEG_SIGNATURE)) {
    return 'jpg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    return 'png';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  // Các định dạng khác, file nối đuôi giả.
  return null;
}
