import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AuthService } from './auth.service';
import {
  LoginResponseDto,
  LogoutResponseDto,
  RefreshResponseDto,
  RegisterResponseDto,
  RequestVerifyEmailResponseDto,
  VerifyEmailResponseDto,
} from './dto/auth-response.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { RegisterDto } from './dto/register.dto';
import { VerifyEmailQueryDto } from './dto/verify-email-query.dto';

/**
 * Controller xác thực (`register`, `login`, `refresh`, `logout`, `google`, `verify-email`).
 *
 * Lưu ý (`NFR-002`, `ADR-003`):
 * - Gắn `@UseGuards(ThrottlerGuard)` CỤC BỘ trên `register`, `login` và `verify-email/request` (10 req/phút/IP),
 *   không bật global rate limit để tránh ảnh hưởng test concurrency.
 */
@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('register')
  @ApiOperation({ summary: 'Đăng ký tài khoản mới bằng Email & Mật khẩu' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  @ApiConflictResponse({ description: 'Email đã tồn tại (EMAIL_ALREADY_EXISTS)' })
  @ApiTooManyRequestsResponse({ description: 'Vượt quá 10 request/phút/IP (TOO_MANY_REQUESTS)' })
  register(@Body() dto: RegisterDto): Promise<RegisterResponseDto> {
    return this.authService.register(dto);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng nhập bằng Email & Mật khẩu' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({ description: 'Sai thông tin đăng nhập (INVALID_CREDENTIALS)' })
  @ApiTooManyRequestsResponse({ description: 'Vượt quá 10 request/phút/IP (TOO_MANY_REQUESTS)' })
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(dto);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm mới cặp token bằng Refresh Token (Atomic Rotation)' })
  @ApiOkResponse({ type: RefreshResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({
    description:
      'Token không hợp lệ hoặc phát hiện reuse (INVALID_REFRESH_TOKEN / TOKEN_REUSE_DETECTED)',
  })
  refresh(@Body() dto: RefreshTokenDto): Promise<RefreshResponseDto> {
    return this.authService.refresh(dto);
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng xuất và xóa cứng Refresh Token (Idempotent)' })
  @ApiOkResponse({ type: LogoutResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  logout(@Body() dto: RefreshTokenDto): Promise<LogoutResponseDto> {
    return this.authService.logout(dto);
  }

  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Đăng nhập bằng Google OAuth 2.0 (idToken)' })
  @ApiOkResponse({ type: LoginResponseDto })
  @ApiBadRequestResponse({ description: 'Dữ liệu đầu vào không hợp lệ (VALIDATION_ERROR)' })
  @ApiUnauthorizedResponse({
    description:
      'Google idToken không hợp lệ hoặc email chưa xác thực (UNAUTHORIZED / GOOGLE_EMAIL_NOT_VERIFIED)',
  })
  @ApiConflictResponse({
    description: 'Email đã liên kết với một Google ID khác (GOOGLE_ACCOUNT_CONFLICT)',
  })
  loginWithGoogle(@Body() dto: GoogleLoginDto): Promise<LoginResponseDto> {
    return this.authService.loginWithGoogle(dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.CUSTOMER)
  @UseGuards(ThrottlerGuard)
  @Post('verify-email/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Yêu cầu gửi email xác thực tài khoản (CUSTOMER)' })
  @ApiOkResponse({ type: RequestVerifyEmailResponseDto })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai accessToken (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ tài khoản CUSTOMER mới có quyền gọi (FORBIDDEN)' })
  @ApiTooManyRequestsResponse({ description: 'Vượt quá 10 request/phút/IP (TOO_MANY_REQUESTS)' })
  requestEmailVerification(
    @CurrentUser('sub') userId: string,
  ): Promise<RequestVerifyEmailResponseDto> {
    return this.authService.requestEmailVerification(userId);
  }

  @Public()
  @Get('verify-email')
  @ApiOperation({ summary: 'Xác thực email tài khoản bằng token từ hộp thư (Idempotent)' })
  @ApiOkResponse({ type: VerifyEmailResponseDto })
  @ApiBadRequestResponse({
    description:
      'Thiếu token hoặc token xác thực sai/hết hạn 24h (VALIDATION_ERROR / INVALID_VERIFY_TOKEN)',
  })
  verifyEmail(@Query() query: VerifyEmailQueryDto): Promise<VerifyEmailResponseDto> {
    return this.authService.verifyEmail(query);
  }
}
