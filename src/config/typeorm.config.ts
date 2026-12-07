import { config as loadEnv } from 'dotenv';
import { join } from 'path';
import { DataSource, type DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

loadEnv();

/**
 * Tạo cấu hình `DataSourceOptions` dùng chung cho cả NestJS (`TypeOrmModule.forRootAsync`)
 * và TypeORM CLI (`AppDataSource`).
 *
 * Guardrails (`NFR-012`, `ADR-001`):
 * - Luôn đặt `synchronize: false` (100% thay đổi schema qua TypeORM Migrations).
 * - Bắt buộc dùng `SnakeNamingStrategy` để ánh xạ `camelCase` (TS) <-> `snake_case` (PostgreSQL).
 */
export function buildTypeOrmOptions(databaseUrl: string, _nodeEnv?: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    migrationsTableName: 'migrations',
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    migrations: [join(__dirname, '..', 'database', 'migrations', '*{.ts,.js}')],
    logging: _nodeEnv === 'development' ? ['error', 'warn', 'migration'] : ['error'],
  };
}

/**
 * Instance `DataSource` duy nhất cho TypeORM CLI (`npm run migration:run`, `migration:revert`, `migration:show`).
 * Lưu ý: TypeORM CLI yêu cầu file cấu hình chỉ export đúng 1 instance `DataSource`.
 */
export const AppDataSource = new DataSource(
  buildTypeOrmOptions(process.env.DATABASE_URL ?? '', process.env.NODE_ENV),
);
