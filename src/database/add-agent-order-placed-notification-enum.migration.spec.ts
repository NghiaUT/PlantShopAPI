import { type QueryRunner } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { NotificationType, PG_ENUM_NAMES } from '../common/enums/database.enums';
import { buildTypeOrmOptions } from '../config/typeorm.config';
import { AddEmailVerifyTokenIndex1798000000000 } from './migrations/1798000000000-AddEmailVerifyTokenIndex';
import { AddAgentOrderPlacedNotificationEnum1798100000000 } from './migrations/1798100000000-AddAgentOrderPlacedNotificationEnum';
import { AddPhase4AgentNativeTables1798200000000 } from './migrations/1798200000000-AddPhase4AgentNativeTables';

function normalizeSql(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim();
}

function createMockQueryRunner(): {
  queryRunner: QueryRunner;
  queries: string[];
  query: jest.Mock;
} {
  const queries: string[] = [];
  const query = jest.fn((sql: string) => {
    queries.push(normalizeSql(sql));
    return Promise.resolve();
  });

  return {
    queryRunner: { query } as unknown as QueryRunner,
    queries,
    query,
  };
}

function extractMigrationTimestamp(migrationName: string): number {
  const match = /(\d{13})$/.exec(migrationName);
  if (!match) {
    throw new Error(`Invalid migration timestamp in name: ${migrationName}`);
  }
  return Number(match[1]);
}

describe('AddAgentOrderPlacedNotificationEnum1798100000000 (T-402)', () => {
  const migration = new AddAgentOrderPlacedNotificationEnum1798100000000();

  describe('metadata & TypeORM transaction config', () => {
    it('nên đặt tên migration đúng chuẩn và timestamp lớn hơn AddEmailVerifyTokenIndex1798000000000, nhỏ hơn AddPhase4AgentNativeTables1798200000000', () => {
      const prevMigration = new AddEmailVerifyTokenIndex1798000000000();
      const nextMigration = new AddPhase4AgentNativeTables1798200000000();

      expect(migration.name).toBe('AddAgentOrderPlacedNotificationEnum1798100000000');

      const prevTs = extractMigrationTimestamp(prevMigration.name);
      const currentTs = extractMigrationTimestamp(migration.name);
      const nextTs = extractMigrationTimestamp(nextMigration.name);

      expect(currentTs).toBeGreaterThan(prevTs);
      expect(currentTs).toBeLessThan(nextTs);
    });

    it('nên khai báo public readonly transaction = false theo ADR-019', () => {
      expect(migration.transaction).toBe(false);
    });

    it.each([
      {
        nodeEnv: 'development',
        expectedLogging: ['error', 'warn', 'migration'],
      },
      {
        nodeEnv: 'production',
        expectedLogging: ['error'],
      },
      {
        nodeEnv: undefined,
        expectedLogging: ['error'],
      },
    ])(
      'nên cấu hình migrationsTransactionMode = "each" trong buildTypeOrmOptions với nodeEnv=$nodeEnv để TypeORM cho phép override transaction = false',
      ({ nodeEnv, expectedLogging }) => {
        const databaseUrl = 'postgresql://plantshop:secret@localhost:5432/plantshop';
        const options = buildTypeOrmOptions(databaseUrl, nodeEnv);

        expect(options.type).toBe('postgres');
        expect(options.synchronize).toBe(false);
        expect(options.migrationsTableName).toBe('migrations');
        expect(options.migrationsTransactionMode).toBe('each');
        expect(options.namingStrategy).toBeInstanceOf(SnakeNamingStrategy);
        expect(options.logging).toEqual(expectedLogging);
        if (options.type === 'postgres') {
          expect(options.url).toBe(databaseUrl);
        }
      },
    );

    it('nên mở rộng NotificationType có đủ BACK_IN_STOCK và AGENT_ORDER_PLACED khớp PG_ENUM_NAMES.NOTIFICATION_TYPE', () => {
      expect(NotificationType).toEqual({
        BACK_IN_STOCK: 'BACK_IN_STOCK',
        AGENT_ORDER_PLACED: 'AGENT_ORDER_PLACED',
      });
      expect(PG_ENUM_NAMES.NOTIFICATION_TYPE).toBe('notification_type_enum');
    });
  });

  describe('up', () => {
    it('nên chạy ALTER TYPE "notification_type_enum" ADD VALUE IF NOT EXISTS \'AGENT_ORDER_PLACED\'', async () => {
      const { queryRunner, queries, query } = createMockQueryRunner();
      await migration.up(queryRunner);

      expect(query).toHaveBeenCalledTimes(1);
      expect(queries).toEqual([
        `ALTER TYPE "notification_type_enum" ADD VALUE IF NOT EXISTS 'AGENT_ORDER_PLACED'`,
      ]);
    });
  });

  describe('down', () => {
    it('nên hoàn tất sạch (no-op an toàn) mà không xóa notification_type_enum hay chạy DDL phá dữ liệu', async () => {
      const { queryRunner, queries, query } = createMockQueryRunner();
      await expect(migration.down(queryRunner)).resolves.toBeUndefined();

      expect(query).not.toHaveBeenCalled();
      expect(queries).toEqual([]);
    });
  });
});
