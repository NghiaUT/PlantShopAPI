import { Transform } from 'class-transformer';

/**
 * Custom decorator parse query boolean (`'true' -> true`, `'false' -> false`) theo `NFR-003`.
 *
 * CẤM dùng `@Type(() => Boolean)` vì chuỗi `'false'` sẽ bị JavaScript ép thành `true`.
 * ```ts
 * return Transform(({ value }: { value: unknown }) =>
 *   value === 'true' ? true : value === 'false' ? false : value,
 * );
 * ```
 * Giá trị khác `'true'`/`'false'` giữ nguyên để `@IsBoolean()` trả `400 VALIDATION_ERROR`.
 */
export function TransformBoolean(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  );
}
