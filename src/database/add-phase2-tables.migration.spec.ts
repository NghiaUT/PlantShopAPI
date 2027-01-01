import { type QueryRunner } from 'typeorm';
import {
  NotificationType,
  PG_ENUM_NAMES,
  ReviewStatus,
  ReviewTag,
} from '../common/enums/database.enums';
import { AddPhase2Tables1797385200000 } from './migrations/1797385200000-AddPhase2Tables';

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

describe('AddPhase2Tables1797385200000 (T-201)', () => {
  describe('database.enums Phase 2', () => {
    it('nên khai báo đầy đủ enum ReviewTag (PACKAGING_SAFE, HEALTHY_ROOTS, MATCHES_PHOTO, FAST_DELIVERY)', () => {
      expect(ReviewTag).toEqual({
        PACKAGING_SAFE: 'PACKAGING_SAFE',
        HEALTHY_ROOTS: 'HEALTHY_ROOTS',
        MATCHES_PHOTO: 'MATCHES_PHOTO',
        FAST_DELIVERY: 'FAST_DELIVERY',
      });
    });

    it('nên khai báo đầy đủ enum ReviewStatus (VISIBLE, HIDDEN) và PG_ENUM_NAMES.REVIEW_STATUS', () => {
      expect(ReviewStatus).toEqual({
        VISIBLE: 'VISIBLE',
        HIDDEN: 'HIDDEN',
      });
      expect(PG_ENUM_NAMES.REVIEW_STATUS).toBe('review_status_enum');
    });

    it('nên khai báo đầy đủ enum NotificationType (bao gồm BACK_IN_STOCK) và PG_ENUM_NAMES.NOTIFICATION_TYPE', () => {
      expect(NotificationType.BACK_IN_STOCK).toBe('BACK_IN_STOCK');
      expect(Object.values(NotificationType)).toContain('BACK_IN_STOCK');
      expect(PG_ENUM_NAMES.NOTIFICATION_TYPE).toBe('notification_type_enum');
    });

    it('không nên khai báo PG_ENUM_NAMES cho ReviewTag vì lưu dạng jsonb array', () => {
      expect(Object.keys(PG_ENUM_NAMES)).not.toContain('REVIEW_TAG');
      expect(Object.values(PG_ENUM_NAMES)).not.toContain('review_tag_enum');
    });
  });

  describe('up', () => {
    const migration = new AddPhase2Tables1797385200000();

    async function runUp(): Promise<string[]> {
      const { queryRunner, queries } = createMockQueryRunner();
      await migration.up(queryRunner);
      return queries;
    }

    it('nên tạo 2 PostgreSQL ENUM types (review_status_enum, notification_type_enum)', async () => {
      expect(migration.name).toBe('AddPhase2Tables1797385200000');

      const queries = await runUp();
      const reviewStatusIdx = queries.findIndex(
        (sql) => sql === `CREATE TYPE "review_status_enum" AS ENUM ('VISIBLE', 'HIDDEN')`,
      );
      const notificationTypeIdx = queries.findIndex(
        (sql) => sql === `CREATE TYPE "notification_type_enum" AS ENUM ('BACK_IN_STOCK')`,
      );
      const firstCreateTableIdx = queries.findIndex((sql) => sql.startsWith('CREATE TABLE '));

      expect(reviewStatusIdx).toBeGreaterThanOrEqual(0);
      expect(notificationTypeIdx).toBeGreaterThanOrEqual(0);
      expect(firstCreateTableIdx).toBeGreaterThan(reviewStatusIdx);
      expect(firstCreateTableIdx).toBeGreaterThan(notificationTypeIdx);

      const createTypeQueries = queries.filter((sql) => sql.startsWith('CREATE TYPE '));
      expect(createTypeQueries).toHaveLength(2);
      expect(createTypeQueries.some((sql) => /review_tag/i.test(sql))).toBe(false);
    });

    it('nên tạo bảng reviews với đầy đủ cột, CHECK (rating 1..5), UNIQUE(order_item_id) và FKs ON DELETE RESTRICT', async () => {
      const queries = await runUp();
      const reviewsSql = queries.find((sql) => sql.startsWith('CREATE TABLE "reviews"'));

      expect(reviewsSql).toBeDefined();
      expect(reviewsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(reviewsSql).toContain('"user_id" uuid NOT NULL');
      expect(reviewsSql).toContain('"product_id" uuid NOT NULL');
      expect(reviewsSql).toContain('"order_item_id" uuid NOT NULL');
      expect(reviewsSql).toContain('"rating" integer NOT NULL');
      expect(reviewsSql).toContain('"comment" varchar(1000) NULL');
      expect(reviewsSql).toMatch(/"tags" jsonb NOT NULL DEFAULT '\[\]'/i);
      expect(reviewsSql).toContain(`"status" "review_status_enum" NOT NULL DEFAULT 'VISIBLE'`);
      expect(reviewsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(reviewsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(reviewsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(reviewsSql).toMatch(/UNIQUE\s*\("order_item_id"\)/i);
      expect(reviewsSql).toMatch(
        /CHECK\s*\(\s*"?rating"?\s*>=\s*1\s+AND\s+"?rating"?\s*<=\s*5\s*\)|CHECK\s*\(\s*"?rating"?\s+BETWEEN\s+1\s+AND\s+5\s*\)/i,
      );
      expect(reviewsSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE RESTRICT/i,
      );
      expect(reviewsSql).toMatch(
        /FOREIGN KEY\s*\("product_id"\)\s*REFERENCES\s*"products"\s*\("id"\)\s*ON DELETE RESTRICT/i,
      );
      expect(reviewsSql).toMatch(
        /FOREIGN KEY\s*\("order_item_id"\)\s*REFERENCES\s*"order_items"\s*\("id"\)\s*ON DELETE RESTRICT/i,
      );
    });

    it('nên tạo bảng wishlists với UNIQUE(user_id, product_id) và FKs ON DELETE CASCADE', async () => {
      const queries = await runUp();
      const wishlistsSql = queries.find((sql) => sql.startsWith('CREATE TABLE "wishlists"'));

      expect(wishlistsSql).toBeDefined();
      expect(wishlistsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(wishlistsSql).toContain('"user_id" uuid NOT NULL');
      expect(wishlistsSql).toContain('"product_id" uuid NOT NULL');
      expect(wishlistsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(wishlistsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(wishlistsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(wishlistsSql).toMatch(/UNIQUE\s*\("user_id",\s*"product_id"\)/i);
      expect(wishlistsSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
      expect(wishlistsSql).toMatch(
        /FOREIGN KEY\s*\("product_id"\)\s*REFERENCES\s*"products"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
    });

    it('nên tạo bảng notifications với type, metadata jsonb, is_read và FK user_id ON DELETE CASCADE', async () => {
      const queries = await runUp();
      const notificationsSql = queries.find((sql) =>
        sql.startsWith('CREATE TABLE "notifications"'),
      );

      expect(notificationsSql).toBeDefined();
      expect(notificationsSql).toContain('"id" uuid NOT NULL DEFAULT gen_random_uuid()');
      expect(notificationsSql).toContain('"user_id" uuid NOT NULL');
      expect(notificationsSql).toContain(
        `"type" "notification_type_enum" NOT NULL DEFAULT 'BACK_IN_STOCK'`,
      );
      expect(notificationsSql).toContain('"title" varchar(200) NOT NULL');
      expect(notificationsSql).toContain('"message" varchar(500) NOT NULL');
      expect(notificationsSql).toMatch(/"metadata" jsonb NOT NULL DEFAULT '\{\}'/i);
      expect(notificationsSql).toContain('"is_read" boolean NOT NULL DEFAULT false');
      expect(notificationsSql).toContain('"created_at" timestamptz NOT NULL DEFAULT NOW()');
      expect(notificationsSql).toContain('"updated_at" timestamptz NOT NULL DEFAULT NOW()');

      expect(notificationsSql).toMatch(/PRIMARY KEY\s*\("id"\)/i);
      expect(notificationsSql).toMatch(
        /FOREIGN KEY\s*\("user_id"\)\s*REFERENCES\s*"users"\s*\("id"\)\s*ON DELETE CASCADE/i,
      );
    });

    it('nên tạo composite indexes idx_reviews_product_status_created_at và idx_notifications_user_created_at', async () => {
      const queries = await runUp();
      const reviewsTableIdx = queries.findIndex((sql) => sql.startsWith('CREATE TABLE "reviews"'));
      const notificationsTableIdx = queries.findIndex((sql) =>
        sql.startsWith('CREATE TABLE "notifications"'),
      );
      const reviewsIndexIdx = queries.findIndex(
        (sql) =>
          sql ===
          'CREATE INDEX "idx_reviews_product_status_created_at" ON "reviews" ("product_id", "status", "created_at" DESC)',
      );
      const notificationsIndexIdx = queries.findIndex(
        (sql) =>
          sql ===
          'CREATE INDEX "idx_notifications_user_created_at" ON "notifications" ("user_id", "created_at" DESC)',
      );

      expect(reviewsIndexIdx).toBeGreaterThan(reviewsTableIdx);
      expect(notificationsIndexIdx).toBeGreaterThan(notificationsTableIdx);
    });

    it('nên gắn trigger trg_<table>_updated_at tái sử dụng set_updated_at() cho cả 3 bảng', async () => {
      const queries = await runUp();
      const tables = ['reviews', 'wishlists', 'notifications'] as const;

      for (const table of tables) {
        const tableIdx = queries.findIndex((sql) => sql.startsWith(`CREATE TABLE "${table}"`));
        const triggerIdx = queries.findIndex(
          (sql) =>
            sql ===
            `CREATE TRIGGER "trg_${table}_updated_at" BEFORE UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"()`,
        );

        expect(triggerIdx).toBeGreaterThan(tableIdx);
      }
    });
  });

  describe('down', () => {
    const migration = new AddPhase2Tables1797385200000();

    async function runDown(): Promise<string[]> {
      const { queryRunner, queries } = createMockQueryRunner();
      await migration.down(queryRunner);
      return queries;
    }

    it('nên xóa 3 bảng theo thứ tự ngược (notifications, wishlists, reviews) trước khi xóa 2 PG ENUM types', async () => {
      const queries = await runDown();
      const dropNotificationsIdx = queries.indexOf('DROP TABLE IF EXISTS "notifications"');
      const dropWishlistsIdx = queries.indexOf('DROP TABLE IF EXISTS "wishlists"');
      const dropReviewsIdx = queries.indexOf('DROP TABLE IF EXISTS "reviews"');
      const dropNotificationTypeIdx = queries.indexOf(
        'DROP TYPE IF EXISTS "notification_type_enum"',
      );
      const dropReviewStatusIdx = queries.indexOf('DROP TYPE IF EXISTS "review_status_enum"');

      expect(dropNotificationsIdx).toBeGreaterThanOrEqual(0);
      expect(dropWishlistsIdx).toBeGreaterThan(dropNotificationsIdx);
      expect(dropReviewsIdx).toBeGreaterThan(dropWishlistsIdx);
      expect(dropNotificationTypeIdx).toBeGreaterThan(dropReviewsIdx);
      expect(dropReviewStatusIdx).toBeGreaterThan(dropReviewsIdx);
    });

    it('nên giữ nguyên hàm set_updated_at() vì 7 bảng Phase 1 vẫn đang dùng', async () => {
      const queries = await runDown();
      expect(queries.some((sql) => /DROP FUNCTION/i.test(sql))).toBe(false);
      expect(queries.some((sql) => /set_updated_at/i.test(sql))).toBe(false);
    });
  });
});
