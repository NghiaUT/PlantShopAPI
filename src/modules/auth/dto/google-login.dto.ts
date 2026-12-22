import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * DTO đầu vào cho `POST /api/v1/auth/google` (`T-302`, `FR-007`, `api-specification.md`).
 */
export class GoogleLoginDto {
  @ApiProperty({
    description: 'Google OAuth 2.0 ID Token nhận từ Google Sign-In client',
    example: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjE2NzAyN2...',
  })
  @IsString()
  @IsNotEmpty()
  idToken: string;
}
