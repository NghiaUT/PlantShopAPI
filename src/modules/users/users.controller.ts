import { Controller, Get, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser, type JwtUserPayload } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { UsersService } from './users.service';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';

/**
 * Controller cho tài nguyên người dùng (`GET /api/v1/users/me`).
 *
 * Lưu ý phạm vi (`FR-006`, Out-of-Scope V1):
 * - Chỉ triển khai `GET /users/me` cho `CUSTOMER` và `ADMIN`.
 * - Không thêm `PATCH /users/me` trong V1.
 * - Được bảo vệ bởi global `JwtAuthGuard` và `RolesGuard` (`T-106`).
 */
@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @Get('me')
  @ApiOperation({ summary: 'Xem hồ sơ người dùng hiện tại' })
  @ApiOkResponse({ type: UserProfileResponseDto })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc không hợp lệ access token (UNAUTHORIZED)' })
  async getMe(@CurrentUser() currentUser?: JwtUserPayload): Promise<UserProfileResponseDto> {
    if (!currentUser?.sub)
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.UNAUTHORIZED,
        message: 'Unauthorized',
      });
    return this.usersService.getProfile(currentUser.sub);
  }
}
