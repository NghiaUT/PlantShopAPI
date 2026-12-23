import { HttpStatus, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, type Transporter } from 'nodemailer';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';
import { verifyEmailTemplate } from '../../../common/utils/email-templates.util';

/**
 * Dữ liệu gửi email xác thực tài khoản (`T-303`, `FR-008`, `BR-028`).
 */
export interface SendVerificationEmailInput {
  to: string;
  fullName: string;
  verifyUrl: string;
}

/**
 * Service gửi email xác thực qua SMTP (Mailpit trên local Docker) sử dụng `nodemailer` (`T-303`, `FR-008`).
 */
@Injectable()
export class EmailVerificationMailerService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailVerificationMailerService.name);
  private readonly CONNECTION_TIMEOUT_MS = 5_000;
  private readonly GREETING_TIMEOUT_MS = 5_000;
  private readonly SOCKET_TIMEOUT_MS = 10_000;

  private cachedTransportKey: string | null = null;
  private cachedTransporter: Transporter | null = null;

  constructor(private readonly configService: ConfigService) {}

  onModuleDestroy(): void {
    this.cachedTransporter?.close?.();
    this.cachedTransporter = null;
    this.cachedTransportKey = null;
  }

  /**
   * Gửi email chứa liên kết xác thực tài khoản tới địa chỉ người dùng (`FR-008`, `BR-028`).
   */
  async sendVerificationEmail(input: SendVerificationEmailInput): Promise<void> {
    const host = this.configService.get<string>('SMTP_HOST')?.trim();
    const rawPort = this.configService.get<number | string>('SMTP_PORT');
    const port = typeof rawPort === 'number' ? rawPort : Number(rawPort);

    if (!host || !Number.isInteger(port) || port < 1 || port > 65535) {
      throw new AppException({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Chưa cấu hình máy chủ gửi email (SMTP)',
      });
    }

    const transporter = this.getTransporter(host, port);

    const safeName = this.escapeHtml(input.fullName);
    const safeUrl = this.escapeHtml(input.verifyUrl);

    try {
      await transporter.sendMail({
        from: 'PlantShop <no-reply@plantshop.local>',
        to: input.to,
        subject: 'Xác thực email tài khoản PlantShop',
        text: `Xin chào ${input.fullName},\n\nVui lòng truy cập đường dẫn sau để xác thực email tài khoản PlantShop của bạn (liên kết có hiệu lực trong 24 giờ):\n${input.verifyUrl}\n`,
        html: verifyEmailTemplate(safeName, safeUrl),
      });
    } catch (error) {
      this.logger.error(
        'Failed to send verification email',
        error instanceof Error ? error.stack : String(error),
      );
      throw new AppException({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Không thể gửi email xác thực, vui lòng thử lại sau',
      });
    }
  }

  private getTransporter(host: string, port: number): Transporter {
    const key = `${host}:${port}`;
    if (!this.cachedTransporter || this.cachedTransportKey !== key) {
      this.cachedTransporter?.close?.();
      this.cachedTransporter = createTransport({
        host,
        port,
        secure: false,
        connectionTimeout: this.CONNECTION_TIMEOUT_MS,
        greetingTimeout: this.GREETING_TIMEOUT_MS,
        socketTimeout: this.SOCKET_TIMEOUT_MS,
      });
      this.cachedTransportKey = key;
    }

    return this.cachedTransporter;
  }

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
