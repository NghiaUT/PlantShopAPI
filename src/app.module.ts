import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { TransformResponseInterceptor } from './common/interceptors/transform-response.interceptor';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

/**
 * Root Module của PlantShop API.
 *
 * 1. Import `ConfigModule` từ `@nestjs/config` và `validateEnv` từ `./config/env.validation`.
 * 2. Đăng ký `ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })` trong mảng `imports`.
 * 3. Các module tiếp theo (`HealthModule` ở T-103, `TypeOrmModule` ở T-104, ...) sẽ được import ở các task sau.
 *
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }), HealthModule],
  controllers: [],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformResponseInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule {}
