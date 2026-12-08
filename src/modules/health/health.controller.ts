import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
  async getHealth(): Promise<HealthCheckResult> {
    return this.healthService.check();
  }
}
