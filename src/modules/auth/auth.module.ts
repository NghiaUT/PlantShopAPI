import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { RefreshTokenCleanupJob } from './jobs/refresh-token-cleanup.job';
import { EmailVerificationMailerService } from './services/email-verification-mailer.service';
import { GoogleTokenVerifierService } from './services/google-token-verifier.service';

/**
 * Module xác thực (`T-106`, mở rộng ở `T-107` và Phase 3).
 * Export `JwtModule` để `JwtAuthGuard` (đăng ký ở `AppModule`) sử dụng được `JwtService`.
 */
@Module({
  imports: [TypeOrmModule.forFeature([RefreshToken]), UsersModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    RefreshTokenCleanupJob,
    GoogleTokenVerifierService,
    EmailVerificationMailerService,
  ],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
