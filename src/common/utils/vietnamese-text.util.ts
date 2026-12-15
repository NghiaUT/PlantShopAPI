/**
 * Tiện ích chuẩn hóa chuỗi tiếng Việt, tạo slug (`T-108`, `BR-008`, `ADR-012`)
 * và escape ký tự wildcard cho truy vấn `ILIKE` (`T-110`, `T-111`, `NFR-011`).
 */

/**
 * Chuẩn hóa chuỗi tiếng Việt về chữ thường, bỏ dấu thanh/dấu mũ,
 * chuyển `đ`/`Đ` -> `d` và gom khoảng trắng thừa (`BR-008`, `ADR-012`).
 */
export function normalizeVietnameseText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Sinh slug kebab-case không dấu từ tên tiếng Việt (`FR-010`, `BR-008`).
 * Ví dụ: `"Cây Để Bàn & Văn Phòng"` -> `"cay-de-ban-van-phong"`.
 */
export function slugifyVietnamese(value: string): string {
  return normalizeVietnameseText(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * Escape các ký tự wildcard đặc biệt trong PostgreSQL `ILIKE` (`\`, `%`, `_`) (`T-110`, `NFR-011`, `ADR-012`).
 */
export function escapeIlikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}
