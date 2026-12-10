import { Transform } from 'class-transformer';

/**
 * Custom decorator để chuẩn hóa các string đầu vào (trim hai đầu string).
 */
export function TransformString(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  );
}
