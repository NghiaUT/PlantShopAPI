import { type MiddlewareConsumer, Module, type NestModule, RequestMethod } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { validateEnv } from './config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { TransformResponseInterceptor } from './common/interceptors/transform-response.interceptor';
import { AgentAuditInterceptor } from './common/interceptors/agent-audit.interceptor';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { DualAuthGuard } from './common/guards/dual-auth.guard';
import { AgentScopeGuard } from './common/guards/agent-scope.guard';
import { AgentRateLimitGuard } from './common/guards/agent-rate-limit.guard';
import { HttpLoggerMiddleware } from './common/middleware/http-logger.middleware';
import { RolesGuard } from './common/guards/roles.guard';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildTypeOrmOptions } from './config/typeorm.config';
import { AuthModule } from './modules/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ProductsModule } from './modules/products/products.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { UsersModule } from './modules/users/users.module';
import { OrdersModule } from './modules/orders/orders.module';
import { ReviewsModule } from './modules/reviews/reviews.module';
import { WishlistsModule } from './modules/wishlists/wishlists.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { AgentAuditModule } from './modules/agent-audit/agent-audit.module';
import { AgentTokensModule } from './modules/agent-tokens/agent-tokens.module';
import { ShoppingPlansModule } from './modules/shopping-plans/shopping-plans.module';
import { CarePlansModule } from './modules/care-plans/care-plans.module';
import { LlmsModule } from './modules/llms/llms.module';
import { EventEmitterModule } from '@nestjs/event-emitter';

/**
 * Root Module của PlantShop API.
 *
 * 1. Import `ConfigModule` từ `@nestjs/config` và `validateEnv` từ `./config/env.validation`.
 * 2. Đăng ký `ConfigModule.forRoot({ isGlobal: true, validate: validateEnv })` trong mảng `imports`.
 *
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'test' ? ['.env.test.local', '.env'] : '.env',
      validate: validateEnv,
    }),
    EventEmitterModule.forRoot(),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }]),
    HealthModule,
    UsersModule,
    AuthModule,
    CategoriesModule,
    UploadsModule,
    ProductsModule,
    OrdersModule,
    ReviewsModule,
    WishlistsModule,
    NotificationsModule,
    PaymentsModule,
    AgentAuditModule,
    AgentTokensModule,
    ShoppingPlansModule,
    CarePlansModule,
    LlmsModule,
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        ...buildTypeOrmOptions(config.getOrThrow('DATABASE_URL'), config.get<string>('NODE_ENV')),
      }),
    }),
  ],
  controllers: [],
  providers: [
    {
      provide: APP_GUARD,
      useClass: DualAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AgentRateLimitGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AgentScopeGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TransformResponseInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AgentAuditInterceptor,
    },
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(HttpLoggerMiddleware)
      .exclude({ path: 'health', method: RequestMethod.GET })
      .forRoutes('{*path}');
  }
}
