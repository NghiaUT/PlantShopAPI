import { config as loadEnv } from 'dotenv';
import { DataSource } from 'typeorm';
import { buildTypeOrmOptions } from '../config/typeorm.config';

loadEnv();

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is required to run TypeORM CLI');
}

/**
 * Instance `DataSource` duy nhất cho TypeORM CLI (`npm run migration:run`, `migration:revert`, `migration:show`).
 */
export const AppDataSource = new DataSource(buildTypeOrmOptions(databaseUrl, process.env.NODE_ENV));
