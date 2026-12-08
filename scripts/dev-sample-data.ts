import { createHash } from 'node:crypto';
import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';
import { UserRole } from '../src/common/enums/database.enums';

/**
 * Script dev nhẹ sinh dữ liệu mẫu trong PostgreSQL để test sớm các service
 */

export interface DevSampleUser {
  id: string;
  email: string;
  passwordHash: string | null;
  fullName: string;
  role: UserRole;
  greenPoints: number;
  isEmailVerified: boolean;
  emailVerifyTokenHash: string | null;
  emailVerifyExpiresAt: Date | null;
  googleId: string | null;
}

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

const DUMMY_BCRYPT_HASH = '$2b$10$devSampleHashOnlyForEarlyServiceTesting000000000000000000';

export const DEV_SAMPLE_USERS: readonly DevSampleUser[] = [
  {
    id: '10000000-0000-4000-8000-000000000001',
    email: 'dev.admin@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Dev Admin PlantShop',
    role: UserRole.ADMIN,
    greenPoints: 0,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000002',
    email: 'dev.customer1@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 120,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000003',
    email: 'dev.customer2@plantshop.local',
    passwordHash: DUMMY_BCRYPT_HASH,
    fullName: 'Tran Thi Binh',
    role: UserRole.CUSTOMER,
    greenPoints: 0,
    isEmailVerified: false,
    emailVerifyTokenHash: sha256Hex('dev-sample-verify-token-customer2'),
    emailVerifyExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    googleId: null,
  },
  {
    id: '10000000-0000-4000-8000-000000000004',
    email: 'dev.oauth@plantshop.local',
    passwordHash: null,
    fullName: 'Le Minh Chau',
    role: UserRole.CUSTOMER,
    greenPoints: 50,
    isEmailVerified: true,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: 'dev-google-sub-0004',
  },
];

async function upsertSampleUsers(client: Client): Promise<void> {
  const sql = `
    INSERT INTO "users" (
      "id",
      "email",
      "password_hash",
      "full_name",
      "role",
      "green_points",
      "is_email_verified",
      "email_verify_token_hash",
      "email_verify_expires_at",
      "google_id"
    )
    VALUES ($1, $2, $3, $4, $5::user_role_enum, $6, $7, $8, $9, $10)
    ON CONFLICT ("email") DO UPDATE SET
      "password_hash" = EXCLUDED."password_hash",
      "full_name" = EXCLUDED."full_name",
      "role" = EXCLUDED."role",
      "green_points" = EXCLUDED."green_points",
      "is_email_verified" = EXCLUDED."is_email_verified",
      "email_verify_token_hash" = EXCLUDED."email_verify_token_hash",
      "email_verify_expires_at" = EXCLUDED."email_verify_expires_at",
      "google_id" = EXCLUDED."google_id"
  `;

  for (const user of DEV_SAMPLE_USERS) {
    await client.query(sql, [
      user.id,
      user.email,
      user.passwordHash,
      user.fullName,
      user.role,
      user.greenPoints,
      user.isEmailVerified,
      user.emailVerifyTokenHash,
      user.emailVerifyExpiresAt,
      user.googleId,
    ]);
  }
}

async function cleanSampleUsers(client: Client): Promise<number> {
  const emails = DEV_SAMPLE_USERS.map((user) => user.email);
  const result = await client.query('DELETE FROM "users" WHERE "email" = ANY($1::varchar[])', [
    emails,
  ]);
  return result.rowCount ?? 0;
}

async function run(): Promise<void> {
  loadEnv();

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    console.error('Lỗi: Thiếu biến môi trường DATABASE_URL trong .env hoặc shell.');
    process.exit(1);
  }

  const isClean = process.argv.includes('--clean');
  const client = new Client({ connectionString: databaseUrl });

  try {
    await client.connect();
    await client.query('BEGIN');

    if (isClean) {
      const deletedCount = await cleanSampleUsers(client);
      await client.query('COMMIT');
      console.log(`Đã xóa ${deletedCount} bản ghi dev sample user.`);
      return;
    }

    await upsertSampleUsers(client);
    await client.query('COMMIT');

    console.log('Đã upsert thành công 4 dev sample users:');
    console.table(
      DEV_SAMPLE_USERS.map((user) => ({
        id: user.id,
        email: user.email,
        role: user.role,
        greenPoints: user.greenPoints,
        isEmailVerified: user.isEmailVerified,
        hasPasswordHash: user.passwordHash !== null,
        hasVerifyTokenHash: user.emailVerifyTokenHash !== null,
        hasGoogleId: user.googleId !== null,
      })),
    );
  } catch (error: unknown) {
    await client.query('ROLLBACK').catch(() => undefined);
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Lỗi khi chạy dev-sample-data: ${message}`);
    console.error(
      'Gợi ý: Đảm bảo PostgreSQL đang chạy (docker compose up -d postgres) và đã chạy migration (npm.cmd run build; npm.cmd run migration:run).',
    );
    process.exitCode = 1;
  } finally {
    await client.end().catch(() => undefined);
  }
}

void run();
