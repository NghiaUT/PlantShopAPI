import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheckResult, HealthService } from './health.service';

/**
 * Endpoint healthcheck cho Docker Compose (`GET /health`, bypass prefix `/api/v1`).
 */
@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /**
   * (lưu ý: route này phải được exclude khỏi global prefix `/api/v1` trong `src/main.ts`,
   * và sau khi có `JwtAuthGuard` ở T-106 cần gắn `@Public()`).
   */
  @Get()
  @ApiOperation({ summary: 'Kiểm tra trạng thái ứng dụng và kết nối DB' })
  async getHealth(): Promise<HealthCheckResult> {
    return this.healthService.check();
  }
}
