/**
 * Transformer chuyển đổi cột `bigint` của PostgreSQL <-> `number` trong TypeScript (`ADR-004`, `NFR-012`).
 * Dùng cho `orders.subtotal`, `orders.shipping_fee`, `orders.discount_amount`, `orders.total_amount`.
 */
export interface BigintValueTransformer {
  to(value: number | null | undefined): string | null;
  from(value: string | null | undefined): number | null;
}

export const bigintTransformer: BigintValueTransformer = {
  to(value: number | null | undefined): string | null {
    return value === null || value === undefined ? null : String(value);
  },

  from(value: string | null | undefined): number | null {
    if (value === null || value === undefined) {
      return null;
    }
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error(`Bigint value out of safe integer range: ${value}`);
    }
    return parsed;
  },
};
