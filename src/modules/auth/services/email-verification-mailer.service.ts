import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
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
export class EmailVerificationMailerService {
  private readonly logger = new Logger(EmailVerificationMailerService.name);

  constructor(private readonly configService: ConfigService) {}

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

    const transporter = createTransport({
      host,
      port,
      secure: false,
    });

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

  private escapeHtml(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
