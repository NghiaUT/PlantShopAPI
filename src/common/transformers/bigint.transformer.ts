import type { ValueTransformer } from 'typeorm';

/**
 * Transformer chuyển đổi cột `bigint` của PostgreSQL <-> `number` trong TypeScript (`ADR-004`, `NFR-012`).
 * Dùng cho `orders.subtotal`, `orders.shipping_fee`, `orders.discount_amount`, `orders.total_amount`.
 */
export const bigintTransformer: ValueTransformer = {
  to(value: number | null | undefined): string | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (!Number.isSafeInteger(value)) {
      throw new Error(`Bigint value out of safe integer range: ${String(value)}`);
    }
    return String(value);
  },

  from(value: string | null | undefined): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (typeof value === 'string' && value.trim() === '') {
      throw new Error('Bigint value cannot be an empty string');
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error(`Bigint value out of safe integer range: ${value}`);
    }
    return parsed;
  },
};
