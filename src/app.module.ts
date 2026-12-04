import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation';

/**
 * Root Module của PlantShop API.
 *
 * 1. Import `ConfigModule` từ `@nestjs/config` và `validateEnv` từ `./config/env.validation`.
 * 2. Đăng ký `ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })` trong mảng `imports`.
 * 3. Các module tiếp theo (`HealthModule` ở T-103, `TypeOrmModule` ở T-104, ...) sẽ được import ở các task sau.
 */
@Module({
  imports: [ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })],
  controllers: [],
  providers: [],
})
export class AppModule {}
