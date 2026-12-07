import { Injectable } from '@nestjs/common';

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
  /**
   * 1. Trong giai đoạn T-103 (trước khi có TypeORM ở T-104): trả về
   *    `{ status: 'ok', database: 'not_configured', timestamp: new Date().toISOString() }`.
   * 2. Sau khi T-104 cấu hình TypeORM `DataSource`: inject `@Optional() private readonly dataSource?: DataSource`,
   *    chạy `await this.dataSource.query('SELECT 1')`.
   *    - Nếu thành công -> `{ status: 'ok', database: 'up', timestamp: ... }`.
   *    - Nếu lỗi -> ném `ServiceUnavailableException` (503) hoặc `AppException` để Docker healthcheck báo unhealthy.
   */
  check(): Promise<HealthCheckResult> {
    return Promise.resolve({
      status: 'ok',
      database: 'not_configured',
      timestamp: new Date().toISOString(),
    });
  }
}
