import { type QueryRunner } from 'typeorm';
import { AddEmailVerifyTokenIndex1798000000000 } from './migrations/1798000000000-AddEmailVerifyTokenIndex';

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

describe('AddEmailVerifyTokenIndex1798000000000', () => {
  const migration = new AddEmailVerifyTokenIndex1798000000000();

  it('nên tạo partial B-Tree index idx_users_email_verify_token_hash trên bảng users', async () => {
    expect(migration.name).toBe('AddEmailVerifyTokenIndex1798000000000');

    const { queryRunner, queries } = createMockQueryRunner();
    await migration.up(queryRunner);

    expect(queries).toEqual([
      'CREATE INDEX "idx_users_email_verify_token_hash" ON "users" ("email_verify_token_hash") WHERE "email_verify_token_hash" IS NOT NULL',
    ]);
  });

  it('nên xóa index idx_users_email_verify_token_hash khi revert migration', async () => {
    const { queryRunner, queries } = createMockQueryRunner();
    await migration.down(queryRunner);

    expect(queries).toEqual(['DROP INDEX IF EXISTS "idx_users_email_verify_token_hash"']);
  });
});
