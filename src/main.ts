import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { Logger, RequestMethod } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { resolve } from 'path';
import { createGlobalValidationPipe } from './common/pipes/validation.pipe';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Entry point khởi động ứng dụng PlantShop API.
 */
export async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.set('trust proxy', 1);
  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })); // Cho phép hiển thị ảnh tĩnh '/uploads' từ domain khác.
  const rawCorsOrigins = configService.get<string>('CORS_ORIGINS', '*').trim();
  const parsedOrigins = rawCorsOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({
    origin: rawCorsOrigins === '*' || parsedOrigins.length === 0 ? '*' : parsedOrigins,
  });
  app.setGlobalPrefix('api/v1', {
    exclude: [
      { path: 'health', method: RequestMethod.GET },
      { path: 'llms.txt', method: RequestMethod.GET },
    ],
  });
  // phục vụ ảnh tĩnh
  const uploadDir = resolve(configService.get<string>('UPLOAD_DIR', './uploads'));
  app.useStaticAssets(uploadDir, { prefix: '/uploads/' });
  app.useGlobalPipes(createGlobalValidationPipe());

  // Cấu hình Swagger UI
  const documentConfig = new DocumentBuilder()
    .setTitle('Plant Shop API')
    .setDescription(
      'RESTful API cho nền tảng thương mại điện tử cây cảnh PlantShop (Auth JWT/Google OAuth/Email Verification, Categories, Products & Plant Match/Accessory Recommendations, Uploads, Orders COD/VNPay & Green Points, Reviews, Wishlists & Back-in-Stock Notifications, Phase 4 Agent-Native PAT/Audit, Shopping Plans, Care Plans & GET /llms.txt Discovery).',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, documentConfig);
  SwaggerModule.setup('docs', app, documentFactory);
  app.enableShutdownHooks();
  await app.listen(port, '0.0.0.0');
  Logger.log(`Hệ thống đang lắng nghe ở PORT ${port}`, 'main.ts bootstrap');
}

void bootstrap();
