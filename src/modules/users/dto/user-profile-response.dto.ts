import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '../../../common/enums/database.enums';

/**
 * DTO phản hồi cho `GET /api/v1/users/me` (`FR-006`, `docs/architecture/api-specification.md`).
 *
 * Lưu ý bảo mật (`NFR-004`): Chỉ whitelist đúng 7 trường công khai của hồ sơ cá nhân;
 * tuyệt đối không thêm `passwordHash`, `emailVerifyTokenHash`, `emailVerifyExpiresAt`, `googleId`.
 */
export class UserProfileResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '10000000-0000-4000-8000-000000000002',
  })
  id: string;

  @ApiProperty({
    format: 'email',
    example: 'customer@plantshop.vn',
  })
  email: string;

  @ApiProperty({
    example: 'Nguyen Van An',
  })
  fullName: string;

  @ApiProperty({
    enum: UserRole,
    example: UserRole.CUSTOMER,
  })
  role: UserRole;

  @ApiProperty({
    example: 0,
    description: 'Điểm xanh hiện có của người dùng (khả dụng từ Phase 3)',
  })
  greenPoints: number;

  @ApiProperty({
    example: false,
    description: 'Trạng thái đã xác thực email hay chưa (khả dụng từ Phase 3)',
  })
  isEmailVerified: boolean;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-08T02:00:00.000Z',
  })
  createdAt: Date;
}
