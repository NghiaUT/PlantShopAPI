import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Migration Phase 4b (`AddPhase4AgentNativeTables` — `T-402`, `NFR-012`, `ADR-019`).
 *
 * Tạo 2 PostgreSQL ENUM types (`shopping_plan_status_enum`, `care_action_type_enum`),
 * bổ sung cột `orders.created_by_agent_token_id` + FK + partial composite index,
 * tạo đủ 6 bảng Phase 4 (`agent_tokens`, `agent_audit_logs`, `shopping_plans`,
 * `shopping_plan_items`, `care_plans`, `care_logs`) kèm toàn bộ ràng buộc `PK`, `FK`,
 * `CHECK`, `UNIQUE`, 6 B-Tree indexes và trigger `set_updated_at()` theo
 * `docs/architecture/data-model.md` §1, §3, §4.1, §4.3, §5.
 */
export class AddPhase4AgentNativeTables1798200000000 implements MigrationInterface {
  name = 'AddPhase4AgentNativeTables1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Tạo 2 PostgreSQL ENUM types của Phase 4 (khớp `PG_ENUM_NAMES` trong `src/common/enums/database.enums.ts`).
    //    Lưu ý: `AgentScope` lưu dạng `text[]` kèm CHECK constraint nên không tạo PG ENUM type.
    await queryRunner.query(
      `CREATE TYPE "shopping_plan_status_enum" AS ENUM ('DRAFT', 'CONVERTED', 'ARCHIVED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "care_action_type_enum" AS ENUM ('WATER', 'FERTILIZE', 'PRUNE', 'MIST', 'NOTE')`,
    );

    // 2. Tạo bảng `agent_tokens` trước `ALTER TABLE "orders"` và `agent_audit_logs`
    await queryRunner.query(`
      CREATE TABLE "agent_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "name" varchar(100) NOT NULL,
        "token_prefix" varchar(16) NOT NULL,
        "token_hash" varchar(64) NOT NULL,
        "scopes" text[] NOT NULL,
        "allow_use_points" boolean NOT NULL DEFAULT false,
        "max_orders_per_day" integer NULL,
        "max_order_subtotal" bigint NULL,
        "shipping_receiver_name" varchar(100) NULL,
        "shipping_phone" varchar(20) NULL,
        "shipping_address" varchar(500) NULL,
        "expires_at" timestamptz NOT NULL,
        "last_used_at" timestamptz NULL,
        "revoked_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_agent_tokens" PRIMARY KEY ("id"),
        CONSTRAINT "uq_agent_tokens_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "fk_agent_tokens_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "chk_agent_tokens_scopes" CHECK (cardinality("scopes") >= 1 AND "scopes" <@ ARRAY['read', 'plan', 'order']::text[]),
        CONSTRAINT "chk_agent_tokens_max_orders_per_day" CHECK ("max_orders_per_day" IS NULL OR "max_orders_per_day" >= 1),
        CONSTRAINT "chk_agent_tokens_max_order_subtotal" CHECK ("max_order_subtotal" IS NULL OR "max_order_subtotal" >= 1000)
      )
    `);

    // 3. Mở rộng bảng `orders` thêm cột `created_by_agent_token_id` + FK (`ON DELETE SET NULL`)
    await queryRunner.query(`
      ALTER TABLE "orders"
      ADD COLUMN "created_by_agent_token_id" uuid NULL
    `);
    await queryRunner.query(`
      ALTER TABLE "orders"
      ADD CONSTRAINT "fk_orders_created_by_agent_token"
      FOREIGN KEY ("created_by_agent_token_id") REFERENCES "agent_tokens" ("id") ON DELETE SET NULL
    `);

    // 4. Tạo 5 bảng Phase 4 còn lại theo thứ tự phụ thuộc khóa ngoại
    await queryRunner.query(`
      CREATE TABLE "agent_audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "token_id" uuid NULL,
        "token_prefix" varchar(16) NOT NULL,
        "mcp_tool" varchar(100) NULL,
        "method" varchar(10) NOT NULL,
        "path" varchar(255) NOT NULL,
        "status_code" integer NOT NULL,
        "error_code" varchar(64) NULL,
        "resource_type" varchar(50) NULL,
        "resource_id" uuid NULL,
        "summary" varchar(300) NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_agent_audit_logs" PRIMARY KEY ("id"),
        CONSTRAINT "fk_agent_audit_logs_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_agent_audit_logs_token" FOREIGN KEY ("token_id") REFERENCES "agent_tokens" ("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "shopping_plans" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "title" varchar(150) NOT NULL,
        "space_profile" jsonb NULL,
        "budget_vnd" bigint NULL,
        "status" "shopping_plan_status_enum" NOT NULL DEFAULT 'DRAFT',
        "converted_order_id" uuid NULL,
        "notes" varchar(1000) NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_shopping_plans" PRIMARY KEY ("id"),
        CONSTRAINT "uq_shopping_plans_converted_order_id" UNIQUE ("converted_order_id"),
        CONSTRAINT "chk_shopping_plans_budget_vnd" CHECK ("budget_vnd" IS NULL OR "budget_vnd" > 0),
        CONSTRAINT "fk_shopping_plans_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_shopping_plans_converted_order" FOREIGN KEY ("converted_order_id") REFERENCES "orders" ("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "shopping_plan_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "plan_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "quantity" integer NOT NULL,
        "rationale" varchar(500) NULL,
        "warnings" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_shopping_plan_items" PRIMARY KEY ("id"),
        CONSTRAINT "uq_shopping_plan_items_plan_product" UNIQUE ("plan_id", "product_id"),
        CONSTRAINT "chk_shopping_plan_items_quantity" CHECK ("quantity" >= 1 AND "quantity" <= 99),
        CONSTRAINT "fk_shopping_plan_items_plan" FOREIGN KEY ("plan_id") REFERENCES "shopping_plans" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_shopping_plan_items_product" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "care_plans" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "order_item_id" uuid NULL,
        "nickname" varchar(120) NOT NULL,
        "light_note" varchar(200) NULL,
        "watering_interval_days" integer NOT NULL,
        "care_tips" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "last_watered_at" timestamptz NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_care_plans" PRIMARY KEY ("id"),
        CONSTRAINT "chk_care_plans_watering_interval_days" CHECK ("watering_interval_days" >= 1 AND "watering_interval_days" <= 30),
        CONSTRAINT "fk_care_plans_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_care_plans_product" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_care_plans_order_item" FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "care_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "care_plan_id" uuid NOT NULL,
        "action_type" "care_action_type_enum" NOT NULL,
        "note" varchar(500) NULL,
        "performed_at" timestamptz NOT NULL DEFAULT NOW(),
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_care_logs" PRIMARY KEY ("id"),
        CONSTRAINT "fk_care_logs_care_plan" FOREIGN KEY ("care_plan_id") REFERENCES "care_plans" ("id") ON DELETE CASCADE
      )
    `);

    // 5. Tạo 6 B-Tree indexes của Phase 4 (`docs/architecture/data-model.md` §5)
    await queryRunner.query(
      `CREATE INDEX "idx_orders_created_by_agent_token_created_at" ON "orders" ("created_by_agent_token_id", "created_at") WHERE "created_by_agent_token_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_agent_tokens_user_revoked_expires" ON "agent_tokens" ("user_id", "revoked_at", "expires_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_agent_audit_logs_user_created_at" ON "agent_audit_logs" ("user_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_shopping_plans_user_status_updated_at" ON "shopping_plans" ("user_id", "status", "updated_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_care_plans_user_active_last_watered" ON "care_plans" ("user_id", "is_active", "last_watered_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_care_logs_care_plan_performed_at" ON "care_logs" ("care_plan_id", "performed_at" DESC)`,
    );

    // 6. Gắn trigger `BEFORE UPDATE` tái sử dụng hàm `"set_updated_at"()` (từ `InitPhase1Schema`)
    const tablesWithUpdatedAt = [
      'agent_tokens',
      'agent_audit_logs',
      'shopping_plans',
      'shopping_plan_items',
      'care_plans',
      'care_logs',
    ] as const;

    for (const table of tablesWithUpdatedAt) {
      await queryRunner.query(`
        CREATE TRIGGER "trg_${table}_updated_at"
        BEFORE UPDATE ON "${table}"
        FOR EACH ROW
        EXECUTE FUNCTION "set_updated_at"()
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // 1. Xóa 5 bảng phụ thuộc theo thứ tự ngược khóa ngoại
    await queryRunner.query(`DROP TABLE IF EXISTS "care_logs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "care_plans"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "shopping_plan_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "shopping_plans"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_audit_logs"`);

    // 2. Gỡ partial index, FK và cột trên `orders` trước khi xóa `agent_tokens`
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_orders_created_by_agent_token_created_at"`);
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "fk_orders_created_by_agent_token"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP COLUMN IF EXISTS "created_by_agent_token_id"`,
    );

    // 3. Xóa bảng `agent_tokens`
    await queryRunner.query(`DROP TABLE IF EXISTS "agent_tokens"`);

    // 4. Xóa 2 PostgreSQL ENUM types của Phase 4 (giữ nguyên `set_updated_at()` và `notification_type_enum`)
    await queryRunner.query(`DROP TYPE IF EXISTS "care_action_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "shopping_plan_status_enum"`);
  }
}
