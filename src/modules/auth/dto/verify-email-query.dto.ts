import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

/**
 * Query DTO cho `GET /api/v1/auth/verify-email?token=...` (`T-303`, `FR-008`, `api-specification.md`).
 */
export class VerifyEmailQueryDto {
  @ApiProperty({
    description: 'Token xác thực email nhận được từ đường dẫn trong hộp thư',
    example: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
  })
  @IsString()
  @IsNotEmpty()
  token: string;
}
