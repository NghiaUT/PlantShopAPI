import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../../common/enums/database.enums';

/**
 * DTO phản hồi cho `POST /api/v1/auth/register` (`FR-002`, `api-specification.md`).
 * Không trả `accessToken` / `refreshToken`, không lộ `passwordHash`.
 */
export class RegisterResponseDto {
  @ApiProperty({ format: 'uuid', example: '10000000-0000-4000-8000-000000000002' })
  id: string;

  @ApiProperty({ format: 'email', example: 'customer@plantshop.vn' })
  email: string;

  @ApiProperty({ example: 'Nguyen Van An' })
  fullName: string;

  @ApiProperty({ enum: UserRole, example: UserRole.CUSTOMER })
  role: UserRole;

  @ApiProperty({ example: 0 })
  greenPoints: number;

  @ApiProperty({ example: false })
  isEmailVerified: boolean;
}

/**
 * Thông tin tóm tắt của user trả kèm khi đăng nhập thành công (`FR-003`).
 */
export class AuthUserSummaryDto {
  @ApiProperty({ format: 'uuid', example: '10000000-0000-4000-8000-000000000002' })
  id: string;

  @ApiProperty({ format: 'email', example: 'customer@plantshop.vn' })
  email: string;

  @ApiProperty({ example: 'Nguyen Van An' })
  fullName: string;

  @ApiProperty({ enum: UserRole, example: UserRole.CUSTOMER })
  role: UserRole;
}

/**
 * DTO phản hồi cho `POST /api/v1/auth/login` (`FR-003`, `api-specification.md`).
 */
export class LoginResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  refreshToken: string;

  @ApiProperty({ type: AuthUserSummaryDto })
  user: AuthUserSummaryDto;
}

/**
 * DTO phản hồi cho `POST /api/v1/auth/refresh` (`FR-004`, `api-specification.md`).
 */
export class RefreshResponseDto {
  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  accessToken: string;

  @ApiProperty({ example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...' })
  refreshToken: string;
}

/**
 * DTO phản hồi cho `POST /api/v1/auth/logout` (`FR-005`, `api-specification.md`).
 */
export class LogoutResponseDto {
  @ApiProperty({ example: true })
  loggedOut: boolean;
}

/**
 * DTO phản hồi cho `POST /api/v1/auth/verify-email/request` (`T-303`, `FR-008`, `api-specification.md`).
 */
export class RequestVerifyEmailResponseDto {
  @ApiProperty({ example: true })
  sent: boolean;
}

/**
 * DTO phản hồi cho `GET /api/v1/auth/verify-email` (`T-303`, `FR-008`, `api-specification.md`).
 */
export class VerifyEmailResponseDto {
  @ApiProperty({ example: true })
  verified: boolean;
}
