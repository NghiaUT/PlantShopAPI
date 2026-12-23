import { Injectable, Logger, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface HealthCheckResult {
  status: 'ok';
  database: 'up';
  timestamp: string;
}

/**
 * Service kiểm tra sức khỏe ứng dụng và kết nối PostgreSQL (`FR-001`, `T-103`, `T-104`).
 */
@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(@Optional() @InjectDataSource() private readonly dataSource?: DataSource) {}

  async check(): Promise<HealthCheckResult> {
    if (!this.dataSource?.isInitialized) {
      this.logger.error('Database connection is not initialized');
      throw new ServiceUnavailableException('Kết nối cơ sở dữ liệu chưa được khởi tạo');
    }

    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'ok', database: 'up', timestamp: new Date().toISOString() };
    } catch (error) {
      this.logger.error(
        'Database health check failed',
        error instanceof Error ? error.stack : String(error),
      );
      throw new ServiceUnavailableException('Cơ sở dữ liệu tạm thời không khả dụng');
    }
  }
}
