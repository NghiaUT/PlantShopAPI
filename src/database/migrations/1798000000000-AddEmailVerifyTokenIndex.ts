import { type MigrationInterface, type QueryRunner } from 'typeorm';

/**
 * Migration bổ sung partial B-Tree index cho `users.email_verify_token_hash`
 * để tránh full table scan khi gọi `GET /api/v1/auth/verify-email` (`FR-008`, `BR-028`).
 */
export class AddEmailVerifyTokenIndex1798000000000 implements MigrationInterface {
  name = 'AddEmailVerifyTokenIndex1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX "idx_users_email_verify_token_hash" ON "users" ("email_verify_token_hash") WHERE "email_verify_token_hash" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "idx_users_email_verify_token_hash"`);
  }
}
