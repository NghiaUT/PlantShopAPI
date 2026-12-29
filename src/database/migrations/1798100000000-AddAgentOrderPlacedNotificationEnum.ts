import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Migration Phase 4a (`AddAgentOrderPlacedNotificationEnum` — `T-402`, `NFR-012`, `ADR-019`).
 *
 * Bổ sung giá trị `'AGENT_ORDER_PLACED'` vào PostgreSQL ENUM `"notification_type_enum"`
 * trong một migration tách biệt với `public readonly transaction = false`, chạy TRƯỚC
 * `AddPhase4AgentNativeTables1798200000000` (`docs/architecture/data-model.md` §1, §3).
 *
 * Lưu ý (`ADR-019`):
 * - PostgreSQL không cho phép sử dụng giá trị ENUM vừa thêm qua `ALTER TYPE ... ADD VALUE`
 *   trong cùng một transaction DDL trước khi commit.
 * - Yêu cầu `migrationsTransactionMode: 'each'` trong `src/config/typeorm.config.ts`
 *   để TypeORM chấp nhận `transaction = false` mà không ném `ForbiddenTransactionModeOverrideError`.
 */
export class AddAgentOrderPlacedNotificationEnum1798100000000 implements MigrationInterface {
  name = 'AddAgentOrderPlacedNotificationEnum1798100000000';

  public readonly transaction = false;

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "notification_type_enum" ADD VALUE IF NOT EXISTS 'AGENT_ORDER_PLACED'`,
    );
  }

  public down(_queryRunner: QueryRunner): Promise<void> {
    // PostgreSQL không hỗ trợ `ALTER TYPE ... DROP VALUE` trực tiếp trên ENUM đang sử dụng.
    // Giữ no-op an toàn để `migration:revert` thoát sạch mà không phá dữ liệu hiện có;
    // chạy lại `migration:run` hoàn toàn idempotent nhờ `ADD VALUE IF NOT EXISTS`,
    // và nếu revert sâu về Phase 2 thì `AddPhase2Tables1797385200000.down()` sẽ drop type này.
    return Promise.resolve();
  }
}
