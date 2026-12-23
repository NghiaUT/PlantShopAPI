import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client, type TokenPayload } from 'google-auth-library';
import { ERROR_CODES } from '../../../common/constants/error-codes';
import { AppException } from '../../../common/exceptions/app.exception';

/**
 * Thông tin tối thiểu trích xuất từ Google ID Token sau khi xác thực (`T-302`, `FR-007`, `BR-027`).
 */
export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

/**
 * Service xác thực Google ID Token bằng `google-auth-library` (`T-302`, `FR-007`).
 */
@Injectable()
export class GoogleTokenVerifierService {
  private cachedClientId: string | null = null;
  private cachedClient: OAuth2Client | null = null;

  constructor(private readonly configService: ConfigService) {}

  /**
   * Xác thực `idToken` với `GOOGLE_CLIENT_ID` và trích xuất thông tin Google profile (`FR-007`, `BR-027`).
   */
  async verifyIdToken(idToken: string): Promise<VerifiedGoogleProfile> {
    const googleClientId = this.configService.get<string>('GOOGLE_CLIENT_ID')?.trim();
    if (!googleClientId) {
      throw new AppException({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Chưa cấu hình đăng nhập Google OAuth',
      });
    }

    const client = this.getClient(googleClientId);
    let payload: TokenPayload | undefined;
    try {
      const ticket = await client.verifyIdToken({
        idToken,
        audience: googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Google ID token không hợp lệ',
      });
    }

    if (!payload?.sub || !payload?.email) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Google ID token không hợp lệ',
      });
    }

    return {
      sub: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified === true,
      name: payload.name ?? null,
    };
  }

  private getClient(googleClientId: string): OAuth2Client {
    if (this.cachedClient && this.cachedClientId === googleClientId) {
      return this.cachedClient;
    }

    this.cachedClient = new OAuth2Client(googleClientId);
    this.cachedClientId = googleClientId;
    return this.cachedClient;
  }
}
