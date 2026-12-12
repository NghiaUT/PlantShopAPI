import { Transform } from 'class-transformer';

/**
 * Custom decorator để chuẩn hóa các string đầu vào (trim hai đầu string).
 */
export function TransformString(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    const formatString = (val: unknown) => {
      return typeof val === 'string' ? val.trim() : val;
    };

    if (Array.isArray(value)) {
      return value.map(formatString);
    }

    return formatString(value);
  });
}
