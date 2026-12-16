import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Migration Phase 2 (`AddPhase2Tables` — `T-201`, `NFR-012`, `ADR-001`).
 *
 * Tạo 2 PostgreSQL ENUM types (`review_status_enum`, `notification_type_enum`),
 * 3 bảng Phase 2 (`reviews`, `wishlists`, `notifications`), các ràng buộc
 * `CHECK`, `UNIQUE`, `FK`, composite B-Tree indexes và gắn trigger `set_updated_at()`
 * theo `docs/architecture/data-model.md`.
 */
export class AddPhase2Tables1797385200000 implements MigrationInterface {
  name = 'AddPhase2Tables1797385200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Tạo 2 PostgreSQL ENUM types khớp `PG_ENUM_NAMES` (`src/common/enums/database.enums.ts`):
    //    - `CREATE TYPE "review_status_enum" AS ENUM ('VISIBLE', 'HIDDEN')`
    //    - `CREATE TYPE "notification_type_enum" AS ENUM ('BACK_IN_STOCK')`
    //    - Lưu ý: `ReviewTag` lưu trong `reviews.tags` dạng `jsonb` array `'[]'`, KHÔNG tạo PG ENUM type.
    //
    // 2. Tạo 3 bảng Phase 2 (`docs/architecture/data-model.md` §4.2, `NFR-012`, `ADR-001`):
    //    - Bảng `reviews`:
    //      - Cột: `id uuid NOT NULL DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`,
    //        `product_id uuid NOT NULL`, `order_item_id uuid NOT NULL`, `rating integer NOT NULL`,
    //        `comment varchar(1000) NULL`, `tags jsonb NOT NULL DEFAULT '[]'::jsonb`,
    //        `status "review_status_enum" NOT NULL DEFAULT 'VISIBLE'`,
    //        `created_at timestamptz NOT NULL DEFAULT NOW()`, `updated_at timestamptz NOT NULL DEFAULT NOW()`.
    //      - Constraints:
    //        - `pk_reviews PRIMARY KEY ("id")`
    //        - `uq_reviews_order_item_id UNIQUE ("order_item_id")`
    //        - `chk_reviews_rating CHECK ("rating" >= 1 AND "rating" <= 5)`
    //        - `fk_reviews_user FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT`
    //        - `fk_reviews_product FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE RESTRICT`
    //        - `fk_reviews_order_item FOREIGN KEY ("order_item_id") REFERENCES "order_items" ("id") ON DELETE RESTRICT`
    //    - Bảng `wishlists`:
    //      - Cột: `id uuid NOT NULL DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`,
    //        `product_id uuid NOT NULL`, `created_at timestamptz NOT NULL DEFAULT NOW()`,
    //        `updated_at timestamptz NOT NULL DEFAULT NOW()`.
    //      - Constraints:
    //        - `pk_wishlists PRIMARY KEY ("id")`
    //        - `uq_wishlists_user_product UNIQUE ("user_id", "product_id")`
    //        - `fk_wishlists_user FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE`
    //        - `fk_wishlists_product FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE`
    //    - Bảng `notifications`:
    //      - Cột: `id uuid NOT NULL DEFAULT gen_random_uuid()`, `user_id uuid NOT NULL`,
    //        `type "notification_type_enum" NOT NULL DEFAULT 'BACK_IN_STOCK'`,
    //        `title varchar(200) NOT NULL`, `message varchar(500) NOT NULL`,
    //        `metadata jsonb NOT NULL DEFAULT '{}'::jsonb`, `is_read boolean NOT NULL DEFAULT false`,
    //        `created_at timestamptz NOT NULL DEFAULT NOW()`, `updated_at timestamptz NOT NULL DEFAULT NOW()`.
    //      - Constraints:
    //        - `pk_notifications PRIMARY KEY ("id")`
    //        - `fk_notifications_user FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE`
    //
    // 3. Tạo B-Tree indexes (`docs/architecture/data-model.md` §5):
    //    - `CREATE INDEX "idx_reviews_product_status_created_at" ON "reviews" ("product_id", "status", "created_at" DESC)`
    //    - `CREATE INDEX "idx_notifications_user_created_at" ON "notifications" ("user_id", "created_at" DESC)`
    //    - (Tùy chọn tối ưu `product.restocked` ở `T-205`: `CREATE INDEX "idx_wishlists_product_id" ON "wishlists" ("product_id")`)
    //
    // 4. Gắn trigger `BEFORE UPDATE` `trg_<table>_updated_at` gọi hàm `"set_updated_at"()`
    //    (đã có từ `InitPhase1Schema1765114800000`) cho 3 bảng: `reviews`, `wishlists`, `notifications`.
    await queryRunner.query(`CREATE TYPE "review_status_enum" AS ENUM ('VISIBLE', 'HIDDEN')`);
    await queryRunner.query(`CREATE TYPE "notification_type_enum" AS ENUM ('BACK_IN_STOCK')`);
    // Không tạo kiểu enum review_tags do lưu dạng jsonb
    // Tạo 3 bảng phase 2 (reviews, wishlists, notifications)
    await queryRunner.query(`
      CREATE TABLE "reviews" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "order_item_id" uuid NOT NULL,
        "rating" integer NOT NULL,
        "comment" varchar(1000) NULL,
        "tags" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "status" "review_status_enum" NOT NULL DEFAULT 'VISIBLE',
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_reviews" PRIMARY KEY ("id"),
        CONSTRAINT "uq_reviews_order_item_id" UNIQUE ("order_item_id"),
        CONSTRAINT "chk_reviews_rating" CHECK ("rating" >= 1 AND "rating" <= 5),
        CONSTRAINT "fk_reviews_user" FOREIGN KEY ("user_id")
        REFERENCES "users" ("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_reviews_product" FOREIGN KEY ("product_id")
        REFERENCES "products" ("id") ON DELETE RESTRICT,
        CONSTRAINT "fk_reviews_order_item" FOREIGN KEY ("order_item_id")
        REFERENCES "order_items" ("id") ON DELETE RESTRICT
      )
      `);
    await queryRunner.query(`
      CREATE TABLE "wishlists" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_wishlists" PRIMARY KEY ("id"),
        CONSTRAINT "uq_wishlists_user_product" UNIQUE ("user_id", "product_id"),
        CONSTRAINT "fk_wishlists_user" FOREIGN KEY ("user_id") 
        REFERENCES "users" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_wishlists_product" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE
      )
      `);
    await queryRunner.query(`
      CREATE TABLE "notifications" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "type" "notification_type_enum" NOT NULL DEFAULT 'BACK_IN_STOCK',
        "title" varchar(200) NOT NULL,
        "message" varchar(500) NOT NULL,
        "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "is_read" boolean NOT NULL DEFAULT false,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_notifications" PRIMARY KEY ("id"),
        CONSTRAINT "fk_notifications_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
      `);

    // Tạo B-Tree indexes (`docs/architecture/data-model.md` §5):
    await queryRunner.query(
      `CREATE INDEX "idx_reviews_product_status_created_at" ON "reviews" ("product_id", "status", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_notifications_user_created_at" ON "notifications" ("user_id", "created_at" DESC)`,
    );
    // Tối ưu product.restocked:
    await queryRunner.query(
      `CREATE INDEX "idx_wishlists_product_id" ON "wishlists" ("product_id")`,
    );

    // Gắn trigger set_updated_at có sẵn ở phase 1 vào 3 bảng trên
    for (const table of ['reviews', 'wishlists', 'notifications']) {
      await queryRunner.query(`
        CREATE TRIGGER "trg_${table}_updated_at"
        BEFORE UPDATE ON "${table}"
        FOR EACH ROW
        EXECUTE FUNCTION "set_updated_at"()
      `);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Lưu ý: KHÔNG xóa hàm `"set_updated_at"()` vì hàm đó thuộc `InitPhase1Schema`
    //    và 7 bảng Phase 1 vẫn đang sử dụng.
    await queryRunner.query(`DROP TABLE IF EXISTS "notifications"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "wishlists"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "reviews"`);

    await queryRunner.query(`DROP TYPE IF EXISTS "notification_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "review_status_enum"`);
  }
}
