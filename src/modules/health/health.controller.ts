import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { HealthCheckResult, HealthService } from './health.service';

/**
 * Endpoint healthcheck cho Docker Compose (`GET /health`, bypass prefix `/api/v1`).
 */
@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Kiểm tra trạng thái ứng dụng và kết nối DB' })
  @ApiOkResponse({
    description: 'Ứng dụng hoạt động và kết nối PostgreSQL sẵn sàng',
    schema: {
      type: 'object',
      properties: {
        status: { type: 'string', example: 'ok' },
        database: { type: 'string', example: 'up' },
        timestamp: { type: 'string', format: 'date-time', example: '2026-12-23T04:00:00.000Z' },
      },
      required: ['status', 'database', 'timestamp'],
    },
  })
  @ApiServiceUnavailableResponse({
    description: 'Kết nối PostgreSQL chưa sẵn sàng hoặc bị lỗi (503 Service Unavailable)',
  })
  async getHealth(): Promise<HealthCheckResult> {
    return this.healthService.check();
  }
}
