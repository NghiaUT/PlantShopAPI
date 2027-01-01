import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { BypassEnvelope } from '../../common/decorators/bypass-envelope.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { LlmsService } from './llms.service';

/**
 * Endpoint khám phá cho AI Agents (`GET /llms.txt`, bypass prefix `/api/v1` & `TransformResponseInterceptor`).
 */
@ApiTags('System')
@Controller('llms.txt')
export class LlmsController {
  constructor(private readonly llmsService: LlmsService) {}

  @Public()
  @BypassEnvelope()
  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @ApiOperation({
    summary: 'Tài liệu khám phá năng lực PlantShop & hướng dẫn kết nối MCP cho AI Agents',
  })
  @ApiProduces('text/plain')
  @ApiOkResponse({
    description: 'Plain-text llms.txt theo chuẩn khám phá AI Agents (FR-035, ADR-017)',
    schema: { type: 'string' },
  })
  getLlmsTxt(): string {
    return this.llmsService.getLlmsTxt();
  }
}
