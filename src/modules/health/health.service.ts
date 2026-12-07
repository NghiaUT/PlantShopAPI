import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface HealthCheckResult {
  status: 'ok' | 'error';
  database: 'up' | 'down' | 'not_configured';
  timestamp: string;
}

/**
 * Service kiểm tra sức khỏe ứng dụng và kết nối PostgreSQL (`FR-001`, `T-103`).
 */
@Injectable()
export class HealthService {
  logger = new Logger(HealthService.name);
  constructor(@Optional() @InjectDataSource() private readonly dataSource?: DataSource) {}
  async check(): Promise<HealthCheckResult> {
    if (!this.dataSource || !this.dataSource.isInitialized) {
      return {
        status: 'error',
        database: 'not_configured',
        timestamp: new Date().toISOString(),
      };
    }

    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
    } catch (error) {
      this.logger.error(error);
      throw new ServiceUnavailableException();
    }
  }
}
