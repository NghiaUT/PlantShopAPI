import { type QueryRunner } from 'typeorm';
import {
  AgentScope,
  CareActionType,
  PG_ENUM_NAMES,
  ShoppingPlanStatus,
} from '../common/enums/database.enums';
import { AddPhase4AgentNativeTables1798200000000 } from './migrations/1798200000000-AddPhase4AgentNativeTables';

function normalizeSql(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

function createMockQueryRunner(): { queryRunner: QueryRunner; queries: string[] } {
  const queries: string[] = [];
  const query = jest.fn((sql: string) => {
    queries.push(normalizeSql(sql));
    return Promise.resolve();
  });

  return {
    queryRunner: { query } as unknown as QueryRunner,
    queries,
  };
}

describe('AddPhase4AgentNativeTables1798200000000 (T-402)', () => {
  describe('database.enums Phase 4', () => {
    it('nên khai báo đầy đủ enum AgentScope (read, plan, order)', () => {
      expect(AgentScope).toEqual({
        READ: 'read',
        PLAN: 'plan',
        ORDER: 'order',
      });
    });

    it('không nên khai báo PG_ENUM_NAMES cho AgentScope vì agent_tokens.scopes lưu dạng text[] kèm CHECK', () => {
      expect(Object.keys(PG_ENUM_NAMES)).not.toContain('AGENT_SCOPE');
      expect(Object.values(PG_ENUM_NAMES)).not.toContain('agent_scope_enum');
    });

    it('nên khai báo đầy đủ enum ShoppingPlanStatus (DRAFT, CONVERTED, ARCHIVED) và PG_ENUM_NAMES.SHOPPING_PLAN_STATUS', () => {
      expect(ShoppingPlanStatus).toEqual({
        DRAFT: 'DRAFT',
        CONVERTED: 'CONVERTED',
        ARCHIVED: 'ARCHIVED',
      });
      expect(PG_ENUM_NAMES.SHOPPING_PLAN_STATUS).toBe('shopping_plan_status_enum');
    });

    it('nên khai báo đầy đủ enum CareActionType (WATER, FERTILIZE, PRUNE, MIST, NOTE) và PG_ENUM_NAMES.CARE_ACTION_TYPE', () => {
      expect(CareActionType).toEqual({
        WATER: 'WATER',
        FERTILIZE: 'FERTILIZE',
        PRUNE: 'PRUNE',
        MIST: 'MIST',
        NOTE: 'NOTE',
      });
      expect(PG_ENUM_NAMES.CARE_ACTION_TYPE).toBe('care_action_type_enum');
    });
  });

  describe('up', () => {
    const migration = new AddPhase4AgentNativeTables1798200000000();

    async function runUp(): Promise<string[]> {
      const { queryRunner, queries } = createMockQueryRunner();
      await migration.up(queryRunner);
      return queries;
    }

    it('nên tạo đúng 2 PostgreSQL ENUM types (shopping_plan_status_enum, care_action_type_enum) trước khi tạo bảng và không tạo agent_scope_enum', async () => {
      expect(migration.name).toBe('AddPhase4AgentNativeTables1798200000000');
      expect((migration as { transaction?: boolean }).transaction).toBeUndefined();

      const queries = await runUp();
      const shoppingPlanStatusIdx = queries.findIndex(
        (sql) =>
          sql ===
          `CREATE TYPE "shopping_plan_status_enum" AS ENUM ('DRAFT', 'CONVERTED', 'ARCHIVED')`,
      );
      const careActionTypeIdx = queries.findIndex(
        (sql) =>
          sql ===
          `CREATE TYPE "care_action_type_enum" AS ENUM ('WATER', 'FERTILIZE', 'PRUNE', 'MIST', 'NOTE')`,
      );
      const firstCreateTableIdx = queries.findIndex((sql) => sql.startsWith('CREATE TABLE '));

      expect(shoppingPlanStatusIdx).toBeGreaterThanOrEqual(0);
      expect(careActionTypeIdx).toBeGreaterThanOrEqual(0);
      expect(firstCreateTableIdx).toBeGreaterThan(shoppingPlanStatusIdx);
      expect(firstCreateTableIdx).toBeGreaterThan(careActionTypeIdx);

      const createTypeQueries = queries.filter((sql) => sql.startsWith('CREATE TYPE '));
      expect(createTypeQueries).toHaveLength(2);
      expect(createTypeQueries.some((sql) => /agent_scope/i.test(sql))).toBe(false);
      expect(createTypeQueries.some((sql) => /notification_type/i.test(sql))).toBe(false);
      expect(queries.some((sql) => /ALTER TYPE/i.test(sql))).toBe(false);
    });

    it('nên tạo bảng agent_tokens với đầy đủ cột, UNIQUE(token_hash), FK users ON DELETE CASCADE và 3 CHECK constraints (scopes, max_orders_per_day >= 1, max_order_subtotal >= 1000)', async () => {
      const queries = await runUp();
      const agentTokensSql = queries.find((sql) => sql.startsWith('CREATE TABLE "agent_tokens"'));

      expect(agentTokensSql).toBeDefined();
      expect(agentTokensSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(agentTokensSql).toContain('"user_id" uuid NOT NULL');
      expect(agentTokensSql).toContain('"name" varchar(100) NOT NULL');
      expect(agentTokensSql).toContain('"token_prefix" varchar(16) NOT NULL');
      expect(agentTokensSql).toContain('"token_hash" varchar(64) NOT NULL');
      expect(agentTokensSql).toContain('"scopes" text[] NOT NULL');
      expect(agentTokensSql).toContain('"allow_use_points" boolean NOT NULL DEFAULT false');
      expect(agentTokensSql).toContain('"max_orders_per_day" integer NULL');
      expect(agentTokensSql).toContain('"max_order_subtotal" bigint NULL');
      expect(agentTokensSql).toContain('"shipping_receiver_name" varchar(100) NULL');
      expect(agentTokensSql).toContain('"shipping_phone" varchar(20) NULL');
      expect(agentTokensSql).toContain('"shipping_address" varchar(500) NULL');
      expect(agentTokensSql).toContain('"expires_at" timestamptz NOT NULL');
      expect(agentTokensSql).toContain('"last_used_at" timestamptz NULL');
      expect(agentTokensSql).toContain('"revoked_at" timestamptz NULL');
      expect(agentTokensSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(agentTokensSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(agentTokensSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(agentTokensSql).toMatch(/UNIQUE\s*\("token_hash"\)/i);
      expect(agentTokensSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(agentTokensSql).toMatch(
        /CHECK\s*\(\s*cardinality\("?scopes"?\)\s*>=\s*1\s+AND\s+"?scopes"?\s*<@\s*ARRAY\['read',\s*'plan',\s*'order'\]::text\[\]\s*\)/i,
      );
      expect(agentTokensSql).toMatch(
        /CHECK\s*\(\s*"?max_orders_per_day"?\s+IS\s+NULL\s+OR\s+"?max_orders_per_day"?\s*>=\s*1\s*\)/i,
      );
      expect(agentTokensSql).toMatch(
        /CHECK\s*\(\s*"?max_order_subtotal"?\s+IS\s+NULL\s+OR\s+"?max_order_subtotal"?\s*>=\s*1000\s*\)/i,
      );
    });

    it('nên mở rộng bảng orders thêm cột created_by_agent_token_id uuid NULL và FK ON DELETE SET NULL sau khi tạo bảng agent_tokens', async () => {
      const queries = await runUp();
      const agentTokensTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "agent_tokens"'),
      );
      const addColumnIdx = queries.findIndex(
        (sql) => sql === 'ALTER TABLE "orders" ADD COLUMN "created_by_agent_token_id" uuid NULL',
      );
      const addFkIdx = queries.findIndex((sql) =>
        /^ALTER TABLE "orders" ADD CONSTRAINT "fk_orders_created_by_agent_token" FOREIGN KEY \("created_by_agent_token_id"\) REFERENCES "agent_tokens" \("id"\) ON DELETE SET NULL$/i.test(
          sql,
        ),
      );

      expect(agentTokensTableIdx).toBeGreaterThanOrEqual(0);
      expect(addColumnIdx).toBeGreaterThan(agentTokensTableIdx);
      expect(addFkIdx).toBeGreaterThan(addColumnIdx);
    });

    it('nên tạo bảng agent_audit_logs với đầy đủ cột và 2 FKs (user_id ON DELETE CASCADE, token_id ON DELETE SET NULL)', async () => {
      const queries = await runUp();
      const agentTokensTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "agent_tokens"'),
      );
      const auditLogsIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "agent_audit_logs"'),
      );
      const auditLogsSql = queries[auditLogsIdx];

      expect(auditLogsIdx).toBeGreaterThan(agentTokensTableIdx);
      expect(auditLogsSql).toBeDefined();
      expect(auditLogsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(auditLogsSql).toContain('"user_id" uuid NOT NULL');
      expect(auditLogsSql).toContain('"token_id" uuid NULL');
      expect(auditLogsSql).toContain('"token_prefix" varchar(16) NOT NULL');
      expect(auditLogsSql).toContain('"mcp_tool" varchar(100) NULL');
      expect(auditLogsSql).toContain('"method" varchar(10) NOT NULL');
      expect(auditLogsSql).toContain('"path" varchar(255) NOT NULL');
      expect(auditLogsSql).toContain('"status_code" integer NOT NULL');
      expect(auditLogsSql).toContain('"error_code" varchar(64) NULL');
      expect(auditLogsSql).toContain('"resource_type" varchar(50) NULL');
      expect(auditLogsSql).toContain('"resource_id" uuid NULL');
      expect(auditLogsSql).toContain('"summary" varchar(300) NULL');
      expect(auditLogsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(auditLogsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(auditLogsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(auditLogsSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(auditLogsSql).toMatch(
        /FOREIGN KEY\s*\("token_id"\)\s*REFERENCES\s*"agent_tokens"\s*\("id"\)\s*ON DELETE SET NULL/i,
      );
    });

    it('nên tạo bảng shopping_plans với status default DRAFT, UNIQUE(converted_order_id), CHECK(budget_vnd > 0) và 2 FKs (users CASCADE, orders SET NULL)', async () => {
      const queries = await runUp();
      const shoppingPlansSql = queries.find((sql) =>
        sql.startsWith('CREATE TABLE "shopping_plans"'),
      );

      expect(shoppingPlansSql).toBeDefined();
      expect(shoppingPlansSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(shoppingPlansSql).toContain('"user_id" uuid NOT NULL');
      expect(shoppingPlansSql).toContain('"title" varchar(150) NOT NULL');
      expect(shoppingPlansSql).toContain('"space_profile" jsonb NULL');
      expect(shoppingPlansSql).toContain('"budget_vnd" bigint NULL');
      expect(shoppingPlansSql).toContain(
        `"status" "shopping_plan_status_enum" NOT NULL DEFAULT 'DRAFT'`,
      );
      expect(shoppingPlansSql).toContain('"converted_order_id" uuid NULL');
      expect(shoppingPlansSql).toContain('"notes" varchar(1000) NULL');
      expect(shoppingPlansSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(shoppingPlansSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(shoppingPlansSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(shoppingPlansSql).toMatch(/UNIQUE\s*\("converted_order_id"\)/i);
      expect(shoppingPlansSql).toMatch(
        /CHECK\s*\(\s*"?budget_vnd"?\s+IS\s+NULL\s+OR\s+"?budget_vnd"?\s*>\s*0\s*\)/i,
      );
      expect(shoppingPlansSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(shoppingPlansSql).toMatch(
        /FOREIGN KEY\s*\("converted_order_id"\)\s*REFERENCES\s*"orders"\s*\("id"\)\s*ON DELETE SET NULL/i,
      );
    });

    it('nên tạo bảng shopping_plan_items với UNIQUE(plan_id, product_id), CHECK(quantity 1..99), warnings jsonb và 2 FKs (shopping_plans CASCADE, products RESTRICT)', async () => {
      const queries = await runUp();
      const shoppingPlansIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "shopping_plans"'),
      );
      const shoppingPlanItemsIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "shopping_plan_items"'),
      );
      const shoppingPlanItemsSql = queries[shoppingPlanItemsIdx];

      expect(shoppingPlanItemsIdx).toBeGreaterThan(shoppingPlansIdx);
      expect(shoppingPlanItemsSql).toBeDefined();
      expect(shoppingPlanItemsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(shoppingPlanItemsSql).toContain('"plan_id" uuid NOT NULL');
      expect(shoppingPlanItemsSql).toContain('"product_id" uuid NOT NULL');
      expect(shoppingPlanItemsSql).toContain('"quantity" integer NOT NULL');
      expect(shoppingPlanItemsSql).toContain('"rationale" varchar(500) NULL');
      expect(shoppingPlanItemsSql).toMatch(/"warnings" jsonb NOT NULL DEFAULT '\[\]'/i);
      expect(shoppingPlanItemsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(shoppingPlanItemsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(shoppingPlanItemsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(shoppingPlanItemsSql).toMatch(/UNIQUE\s*\("plan_id",\s*"product_id"\)/i);
      expect(shoppingPlanItemsSql).toMatch(
        /CHECK\s*\(\s*"?quantity"?\s*>=\s*1\s+AND\s+"?quantity"?\s*<=\s*99\s*\)|CHECK\s*\(\s*"?quantity"?\s+BETWEEN\s+1\s+AND\s+99\s*\)/i,
      );
      expect(shoppingPlanItemsSql).toMatch(
        /FOREIGN KEY\s*\("plan_id"\)\s*REFERENCES\s*"shopping_plans"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(shoppingPlanItemsSql).toMatch(
        /FOREIGN KEY\s*\("product_id"\)\s*REFERENCES\s*"products"\s*\("id"\)\s*ON DELETE RESTRICT/i,
      );
    });

    it('nên tạo bảng care_plans với CHECK(watering_interval_days 1..30), care_tips jsonb, is_active default true và 3 FKs (users CASCADE, products RESTRICT, order_items SET NULL)', async () => {
      const queries = await runUp();
      const carePlansSql = queries.find((sql) => sql.startsWith('CREATE TABLE "care_plans"'));

      expect(carePlansSql).toBeDefined();
      expect(carePlansSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(carePlansSql).toContain('"user_id" uuid NOT NULL');
      expect(carePlansSql).toContain('"product_id" uuid NOT NULL');
      expect(carePlansSql).toContain('"order_item_id" uuid NULL');
      expect(carePlansSql).toContain('"nickname" varchar(120) NOT NULL');
      expect(carePlansSql).toContain('"light_note" varchar(200) NULL');
      expect(carePlansSql).toContain('"watering_interval_days" integer NOT NULL');
      expect(carePlansSql).toMatch(/"care_tips" jsonb NOT NULL DEFAULT '\[\]'/i);
      expect(carePlansSql).toContain('"last_watered_at" timestamptz NULL');
      expect(carePlansSql).toContain('"is_active" boolean NOT NULL DEFAULT true');
      expect(carePlansSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(carePlansSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(carePlansSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(carePlansSql).toMatch(
        /CHECK\s*\(\s*"?watering_interval_days"?\s*>=\s*1\s+AND\s+"?watering_interval_days"?\s*<=\s*30\s*\)|CHECK\s*\(\s*"?watering_interval_days"?\s+BETWEEN\s+1\s+AND\s+30\s*\)/i,
      );
      expect(carePlansSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(carePlansSql).toMatch(
        /FOREIGN KEY\s*\("product_id"\)\s*REFERENCES\s*"products"\s*\("id"\)\s*ON DELETE RESTRICT/i,
      );
      expect(carePlansSql).toMatch(
        /FOREIGN KEY\s*\("order_item_id"\)\s*REFERENCES\s*"order_items"\s*\("id"\)\s*ON DELETE SET NULL/i,
      );
    });

    it('nên tạo bảng care_logs với action_type care_action_type_enum, performed_at default NOW() và FK care_plans ON DELETE CASCADE', async () => {
      const queries = await runUp();
      const carePlansIdx = queries.findIndex((sql) => sql.startsWith('CREATE TABLE "care_plans"'));
      const careLogsIdx = queries.findIndex((sql) => sql.startsWith('CREATE TABLE "care_logs"'));
      const careLogsSql = queries[careLogsIdx];

      expect(careLogsIdx).toBeGreaterThan(carePlansIdx);
      expect(careLogsSql).toBeDefined();
      expect(careLogsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(careLogsSql).toContain('"care_plan_id" uuid NOT NULL');
      expect(careLogsSql).toContain('"action_type" "care_action_type_enum" NOT NULL');
      expect(careLogsSql).toContain('"note" varchar(500) NULL');
      expect(careLogsSql).toContain('"performed_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(careLogsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(careLogsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(careLogsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(careLogsSql).toMatch(
        /FOREIGN KEY\s*\("care_plan_id"\)\s*REFERENCES\s*"care_plans"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
    });

    it('nên tạo đủ 6 B-Tree indexes Phase 4 (bao gồm partial index idx_orders_created_by_agent_token_created_at)', async () => {
      const queries = await runUp();
      const createIndexQueries = queries.filter((sql) => sql.startsWith('CREATE INDEX '));
      expect(createIndexQueries).toHaveLength(6);

      const ordersAddColumnIdx = queries.findIndex(
        (sql) => sql === 'ALTER TABLE "orders" ADD COLUMN "created_by_agent_token_id" uuid NULL',
      );
      const agentTokensTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "agent_tokens"'),
      );
      const auditLogsTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "agent_audit_logs"'),
      );
      const shoppingPlansTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "shopping_plans"'),
      );
      const carePlansTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "care_plans"'),
      );
      const careLogsTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "care_logs"'),
      );

      const expectedIndexes: ReadonlyArray<{ sql: string; afterIdx: number }> = [
        {
          sql: 'CREATE INDEX "idx_orders_created_by_agent_token_created_at" ON "orders" ("created_by_agent_token_id", "created_at") WHERE "created_by_agent_token_id" IS NOT NULL',
          afterIdx: ordersAddColumnIdx,
        },
        {
          sql: 'CREATE INDEX "idx_agent_tokens_user_revoked_expires" ON "agent_tokens" ("user_id", "revoked_at", "expires_at")',
          afterIdx: agentTokensTableIdx,
        },
        {
          sql: 'CREATE INDEX "idx_agent_audit_logs_user_created_at" ON "agent_audit_logs" ("user_id", "created_at" DESC)',
          afterIdx: auditLogsTableIdx,
        },
        {
          sql: 'CREATE INDEX "idx_shopping_plans_user_status_updated_at" ON "shopping_plans" ("user_id", "status", "updated_at" DESC)',
          afterIdx: shoppingPlansTableIdx,
        },
        {
          sql: 'CREATE INDEX "idx_care_plans_user_active_last_watered" ON "care_plans" ("user_id", "is_active", "last_watered_at")',
          afterIdx: carePlansTableIdx,
        },
        {
          sql: 'CREATE INDEX "idx_care_logs_care_plan_performed_at" ON "care_logs" ("care_plan_id", "performed_at" DESC)',
          afterIdx: careLogsTableIdx,
        },
      ];

      for (const { sql, afterIdx } of expectedIndexes) {
        const indexIdx = queries.indexOf(sql);
        expect(indexIdx).toBeGreaterThan(afterIdx);
      }
    });

    it('nên gắn trigger trg_<table>_updated_at tái sử dụng set_updated_at() cho đủ 6 bảng Phase 4', async () => {
      const queries = await runUp();
      const tables = [
        'agent_tokens',
        'agent_audit_logs',
        'shopping_plans',
        'shopping_plan_items',
        'care_plans',
        'care_logs',
      ] as const;

      const createTableQueries = queries.filter((sql) => sql.startsWith('CREATE TABLE '));
      const createTriggerQueries = queries.filter((sql) => sql.startsWith('CREATE TRIGGER '));
      expect(createTableQueries).toHaveLength(6);
      expect(createTriggerQueries).toHaveLength(6);

      for (const table of tables) {
        const tableIdx = queries.findIndex((sql) => sql.startsWith(`CREATE TABLE "${table}"`));
        const triggerIdx = queries.findIndex(
          (sql) =>
            sql ===
            `CREATE TRIGGER "trg_${table}_updated_at" BEFORE UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"()`,
        );

        expect(tableIdx).toBeGreaterThanOrEqual(0);
        expect(triggerIdx).toBeGreaterThan(tableIdx);
      }
    });
  });

  describe('down', () => {
    const migration = new AddPhase4AgentNativeTables1798200000000();

    async function runDown(): Promise<string[]> {
      const { queryRunner, queries } = createMockQueryRunner();
      await migration.down(queryRunner);
      return queries;
    }

    it('nên xóa 5 bảng phụ thuộc, gỡ partial index + FK + cột orders.created_by_agent_token_id trước khi xóa agent_tokens, rồi xóa 2 PG ENUM types', async () => {
      const queries = await runDown();

      const dropCareLogsIdx = queries.indexOf('DROP TABLE IF EXISTS "care_logs"');
      const dropCarePlansIdx = queries.indexOf('DROP TABLE IF EXISTS "care_plans"');
      const dropShoppingPlanItemsIdx = queries.indexOf(
        'DROP TABLE IF EXISTS "shopping_plan_items"',
      );
      const dropShoppingPlansIdx = queries.indexOf('DROP TABLE IF EXISTS "shopping_plans"');
      const dropAgentAuditLogsIdx = queries.indexOf('DROP TABLE IF EXISTS "agent_audit_logs"');
      const dropOrdersPartialIndexIdx = queries.indexOf(
        'DROP INDEX IF EXISTS "idx_orders_created_by_agent_token_created_at"',
      );
      const dropOrdersFkIdx = queries.indexOf(
        'ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "fk_orders_created_by_agent_token"',
      );
      const dropOrdersColIdx = queries.indexOf(
        'ALTER TABLE "orders" DROP COLUMN IF EXISTS "created_by_agent_token_id"',
      );
      const dropAgentTokensIdx = queries.indexOf('DROP TABLE IF EXISTS "agent_tokens"');
      const dropCareActionTypeIdx = queries.indexOf('DROP TYPE IF EXISTS "care_action_type_enum"');
      const dropShoppingPlanStatusIdx = queries.indexOf(
        'DROP TYPE IF EXISTS "shopping_plan_status_enum"',
      );

      expect(dropCareLogsIdx).toBeGreaterThanOrEqual(0);
      expect(dropCarePlansIdx).toBeGreaterThan(dropCareLogsIdx);
      expect(dropShoppingPlanItemsIdx).toBeGreaterThanOrEqual(0);
      expect(dropShoppingPlansIdx).toBeGreaterThan(dropShoppingPlanItemsIdx);
      expect(dropAgentAuditLogsIdx).toBeGreaterThanOrEqual(0);

      expect(dropOrdersPartialIndexIdx).toBeGreaterThanOrEqual(0);
      expect(dropOrdersFkIdx).toBeGreaterThanOrEqual(0);
      expect(dropOrdersColIdx).toBeGreaterThan(dropOrdersPartialIndexIdx);
      expect(dropOrdersColIdx).toBeGreaterThan(dropOrdersFkIdx);

      expect(dropAgentTokensIdx).toBeGreaterThan(dropAgentAuditLogsIdx);
      expect(dropAgentTokensIdx).toBeGreaterThan(dropOrdersFkIdx);
      expect(dropAgentTokensIdx).toBeGreaterThan(dropOrdersColIdx);

      expect(dropCareActionTypeIdx).toBeGreaterThan(dropCareLogsIdx);
      expect(dropShoppingPlanStatusIdx).toBeGreaterThan(dropShoppingPlansIdx);

      const dropTableQueries = queries.filter((sql) => sql.startsWith('DROP TABLE '));
      const dropTypeQueries = queries.filter((sql) => sql.startsWith('DROP TYPE '));
      expect(dropTableQueries).toHaveLength(6);
      expect(dropTypeQueries).toHaveLength(2);
      expect(queries.some((sql) => sql === 'DROP TABLE IF EXISTS "orders"')).toBe(false);
    });

    it('nên giữ nguyên hàm set_updated_at() và notification_type_enum khi revert AddPhase4AgentNativeTables', async () => {
      const queries = await runDown();
      expect(queries.some((sql) => /DROP FUNCTION/i.test(sql))).toBe(false);
      expect(queries.some((sql) => /set_updated_at/i.test(sql))).toBe(false);
      expect(queries.some((sql) => /notification_type_enum/i.test(sql))).toBe(false);
    });
  });
});
