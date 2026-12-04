import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';

/**
 * Entry point khởi động ứng dụng PlantShop API.
 */
export async function bootstrap(): Promise<void> {
  // 1. Import `NestFactory` từ `@nestjs/core`, `Logger` từ `@nestjs/common`,
  //    `ConfigService` từ `@nestjs/config` và `AppModule` từ `./app.module`.
  // 2. Tạo app: `const app = await NestFactory.create(AppModule);`
  // 3. Lấy `port` từ `ConfigService`: `const port = app.get(ConfigService).get<number>('PORT', 3000);`
  // 4. Gọi `await app.listen(port);` và ghi log thông báo đang lắng nghe trên cổng `port`.
  // 5. Gọi `void bootstrap();` ở cuối file sau khi hoàn thiện hàm này.
  //
  // Lưu ý (T-103): `helmet`, CORS, global prefix `/api/v1` (exclude `/health`),
  // `ValidationPipe`, Swagger `/docs` và static `/uploads/*` sẽ được bổ sung ở T-103.
  const app = await NestFactory.create(AppModule);
  const port = app.get(ConfigService).get<number>('PORT', 3000);

  await app.listen(port);
  Logger.log(`Hệ thống đang lắng nghe ở PORT ${port}`, 'main.ts bootstrap');
}

void bootstrap();
