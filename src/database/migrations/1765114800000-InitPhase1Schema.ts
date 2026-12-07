import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Migration Phase 1 (`InitPhase1Schema` — `T-104`, `NFR-012`, `ADR-001`).
 *
 * Tạo 10 PostgreSQL ENUM types, 7 bảng Phase 1 (bao gồm sẵn các cột nullable/default
 * cho Phase 2–3), ràng buộc `CHECK`, `UNIQUE`, `FK (ON DELETE RESTRICT/CASCADE)` và
 * 6 B-Tree indexes theo `docs/architecture/data-model.md`.
 */
export class InitPhase1Schema1765114800000 implements MigrationInterface {
  name = 'InitPhase1Schema1765114800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Tạo 10 PostgreSQL ENUM types (khớp `PG_ENUM_NAMES` trong `src/common/enums/database.enums.ts`)
    await queryRunner.query(`CREATE TYPE "user_role_enum" AS ENUM ('CUSTOMER', 'ADMIN')`);
    await queryRunner.query(
      `CREATE TYPE "product_type_enum" AS ENUM ('PLANT', 'POT', 'SOIL_FERTILIZER', 'MEDICINE')`,
    );
    await queryRunner.query(`CREATE TYPE "product_size_enum" AS ENUM ('SMALL', 'MEDIUM', 'LARGE')`);
    await queryRunner.query(
      `CREATE TYPE "light_requirement_enum" AS ENUM ('LOW_LIGHT', 'MEDIUM_LIGHT', 'BRIGHT_LIGHT')`,
    );
    await queryRunner.query(`CREATE TYPE "care_level_enum" AS ENUM ('EASY', 'MEDIUM', 'HARD')`);
    await queryRunner.query(
      `CREATE TYPE "soil_type_enum" AS ENUM ('STANDARD', 'WELL_DRAINING', 'MOISTURE_RETAINING')`,
    );
    await queryRunner.query(`CREATE TYPE "payment_method_enum" AS ENUM ('COD', 'VNPAY')`);
    await queryRunner.query(
      `CREATE TYPE "order_status_enum" AS ENUM ('PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "payment_status_enum" AS ENUM ('UNPAID', 'PAID', 'FAILED', 'EXPIRED', 'REFUND_PENDING', 'REFUNDED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "cancelled_by_enum" AS ENUM ('CUSTOMER', 'ADMIN', 'SYSTEM')`,
    );

    // 2. Tạo 7 bảng theo thứ tự phụ thuộc khóa ngoại
    await queryRunner.query(`
      CREATE TABLE "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "email" varchar(255) NOT NULL,
        "password_hash" varchar(255) NULL,
        "full_name" varchar(100) NOT NULL,
        "role" "user_role_enum" NOT NULL DEFAULT 'CUSTOMER',
        "green_points" integer NOT NULL DEFAULT 0,
        "is_email_verified" boolean NOT NULL DEFAULT false,
        "email_verify_token_hash" varchar(255) NULL,
        "email_verify_expires_at" timestamptz NULL,
        "google_id" varchar(255) NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_users_email" UNIQUE ("email"),
        CONSTRAINT "uq_users_google_id" UNIQUE ("google_id"),
        CONSTRAINT "chk_users_green_points" CHECK ("green_points" >= 0)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "refresh_tokens" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "token_hash" varchar(64) NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "revoked_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_refresh_tokens" PRIMARY KEY ("id"),
        CONSTRAINT "uq_refresh_tokens_token_hash" UNIQUE ("token_hash"),
        CONSTRAINT "fk_refresh_tokens_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "categories" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(100) NOT NULL,
        "slug" varchar(120) NOT NULL,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_categories" PRIMARY KEY ("id"),
        CONSTRAINT "uq_categories_slug" UNIQUE ("slug")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "products" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "category_id" uuid NOT NULL,
        "name" varchar(200) NOT NULL,
        "scientific_name" varchar(200) NULL,
        "description" text NOT NULL,
        "search_text" text NOT NULL,
        "product_type" "product_type_enum" NOT NULL,
        "price" integer NOT NULL,
        "stock" integer NOT NULL DEFAULT 0,
        "is_active" boolean NOT NULL DEFAULT true,
        "size" "product_size_enum" NULL,
        "soil_type" "soil_type_enum" NULL,
        "light_requirement" "light_requirement_enum" NULL,
        "watering_interval_days" integer NULL,
        "care_level" "care_level_enum" NULL,
        "is_pet_friendly" boolean NULL,
        "toxicity_note" varchar(500) NULL,
        "care_tips" jsonb NULL,
        "avg_rating" double precision NOT NULL DEFAULT 0,
        "rating_count" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_products" PRIMARY KEY ("id"),
        CONSTRAINT "fk_products_category" FOREIGN KEY ("category_id") REFERENCES "categories" ("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_products_price" CHECK ("price" > 0),
        CONSTRAINT "chk_products_stock" CHECK ("stock" >= 0)
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "product_images" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "product_id" uuid NOT NULL,
        "key" varchar(255) NOT NULL,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_product_images" PRIMARY KEY ("id"),
        CONSTRAINT "uq_product_images_product_key" UNIQUE ("product_id", "key"),
        CONSTRAINT "fk_product_images_product" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "orders" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "user_id" uuid NOT NULL,
        "receiver_name" varchar(100) NOT NULL,
        "phone" varchar(20) NOT NULL,
        "address" varchar(500) NOT NULL,
        "payment_method" "payment_method_enum" NOT NULL DEFAULT 'COD',
        "order_status" "order_status_enum" NOT NULL DEFAULT 'PENDING',
        "payment_status" "payment_status_enum" NOT NULL DEFAULT 'UNPAID',
        "subtotal" bigint NOT NULL,
        "shipping_fee" bigint NOT NULL,
        "used_points" integer NOT NULL DEFAULT 0,
        "discount_amount" bigint NOT NULL DEFAULT 0,
        "earned_points" integer NOT NULL DEFAULT 0,
        "total_amount" bigint NOT NULL,
        "is_points_awarded" boolean NOT NULL DEFAULT false,
        "cancel_reason" varchar(500) NULL,
        "cancelled_by" "cancelled_by_enum" NULL,
        "vnp_txn_ref" varchar(32) NULL,
        "vnp_transaction_no" varchar(50) NULL,
        "vnp_pay_date" varchar(20) NULL,
        "payment_expires_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_orders" PRIMARY KEY ("id"),
        CONSTRAINT "uq_orders_vnp_txn_ref" UNIQUE ("vnp_txn_ref"),
        CONSTRAINT "fk_orders_user" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT
      )
    `);

    await queryRunner.query(`
      CREATE TABLE "order_items" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "order_id" uuid NOT NULL,
        "product_id" uuid NOT NULL,
        "product_name" varchar(200) NOT NULL,
        "product_type" "product_type_enum" NOT NULL,
        "size" "product_size_enum" NULL,
        "unit_price" integer NOT NULL,
        "quantity" integer NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT NOW(),
        "updated_at" timestamptz NOT NULL DEFAULT NOW(),
        CONSTRAINT "pk_order_items" PRIMARY KEY ("id"),
        CONSTRAINT "fk_order_items_order" FOREIGN KEY ("order_id") REFERENCES "orders" ("id") ON DELETE CASCADE,
        CONSTRAINT "fk_order_items_product" FOREIGN KEY ("product_id") REFERENCES "products" ("id") ON DELETE RESTRICT,
        CONSTRAINT "chk_order_items_unit_price" CHECK ("unit_price" > 0),
        CONSTRAINT "chk_order_items_quantity" CHECK ("quantity" > 0)
      )
    `);

    // 3. Tạo 6 B-Tree indexes của Phase 1 (`docs/architecture/data-model.md` mục 5)
    await queryRunner.query(
      `CREATE INDEX "idx_orders_vnpay_expiry" ON "orders" ("payment_method", "order_status", "payment_status", "payment_expires_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_orders_user_created_at" ON "orders" ("user_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_products_category_id" ON "products" ("category_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_products_type_active" ON "products" ("product_type", "is_active")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_refresh_tokens_user_id" ON "refresh_tokens" ("user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "idx_refresh_tokens_expires_at" ON "refresh_tokens" ("expires_at")`,
    );

    // 4. Trigger tự động cập nhật `updated_at` khi chạy UPDATE (bao gồm raw SQL atomic UPDATE)
    await queryRunner.query(`
      CREATE OR REPLACE FUNCTION "set_updated_at"()
      RETURNS TRIGGER AS $$
      BEGIN
        NEW."updated_at" = NOW();
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);

    const tablesWithUpdatedAt = [
      'users',
      'refresh_tokens',
      'categories',
      'products',
      'product_images',
      'orders',
      'order_items',
    ];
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
    await queryRunner.query(`DROP TABLE IF EXISTS "order_items"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "orders"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "product_images"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "products"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "categories"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "refresh_tokens"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "users"`);

    await queryRunner.query(`DROP TYPE IF EXISTS "cancelled_by_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "order_status_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "payment_method_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "soil_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "care_level_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "light_requirement_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "product_size_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "product_type_enum"`);
    await queryRunner.query(`DROP TYPE IF EXISTS "user_role_enum"`);
    await queryRunner.query(`DROP FUNCTION IF EXISTS "set_updated_at"()`);
  }
}
