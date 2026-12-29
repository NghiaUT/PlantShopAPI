import { join } from 'path';
import { type DataSourceOptions } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';

/**
 * Tạo cấu hình `DataSourceOptions` dùng chung cho cả NestJS (`TypeOrmModule.forRootAsync`)
 * và TypeORM CLI (`src/database/data-source.ts`).
 *
 * Guardrails (`NFR-012`, `ADR-001`, `ADR-019`):
 * - Luôn đặt `synchronize: false` (100% thay đổi schema qua TypeORM Migrations).
 * - Bắt buộc dùng `SnakeNamingStrategy` để ánh xạ `camelCase` (TS) <-> `snake_case` (PostgreSQL).
 * - Đặt `migrationsTransactionMode: 'each'` để mỗi migration chạy trong transaction độc lập,
 *   đồng thời cho phép migration `AddAgentOrderPlacedNotificationEnum` đặt `transaction = false`
 *   mà không gây `ForbiddenTransactionModeOverrideError`.
 */
export function buildTypeOrmOptions(databaseUrl: string, nodeEnv?: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    migrationsTableName: 'migrations',
    migrationsTransactionMode: 'each',
    entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
    migrations: [join(__dirname, '..', 'database', 'migrations', '*{.ts,.js}')],
    logging: nodeEnv === 'development' ? ['error', 'warn', 'migration'] : ['error'],
  };
}
