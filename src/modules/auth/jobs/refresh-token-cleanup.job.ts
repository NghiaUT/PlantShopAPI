import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { RefreshToken } from '../entities/refresh-token.entity';

/**
 * Cron Job dọn dẹp refresh token quá hạn > 7 ngày lúc 03:00 mỗi ngày (`T-107`, `NFR-006`).
 */
@Injectable()
export class RefreshTokenCleanupJob {
  private readonly logger = new Logger(RefreshTokenCleanupJob.name);
  constructor(
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
  ) {}

  @Cron('0 3 * * *')
  async handleCleanup(): Promise<void> {
    try {
      const result = await this.refreshTokenRepository
        .createQueryBuilder()
        .delete()
        .from(RefreshToken)
        .where("expires_at < NOW() - INTERVAL '7 days'")
        .execute();
      this.logger.log(
        '[Refresh Cleanup] Số bản ghi đã xóa :' + (result.affected ?? 0) + ' bản ghi Refresh Token',
      );
    } catch (error) {
      this.logger.error(
        'Refresh token cleanup failed',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
