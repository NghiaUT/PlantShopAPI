import { Transform } from 'class-transformer';

/**
 * Custom decorator để chuẩn hóa mọi email đầu vào.
 */
export function TransformEmail(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );
}
