import { Body, Controller, HttpCode, HttpStatus, Post, UseGuards } from '@nestjs/common';
import {
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator';
import { AuthService } from './auth.service';
import { LoginResponseDto, RegisterResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

/**
 * Controller xác thực (`T-106`: `register`, `login`).
 *
 * Lưu ý (`NFR-002`, `ADR-003`):
 * - Gắn `@UseGuards(ThrottlerGuard)` CỤC BỘ trên `register` và `login` (10 req/phút/IP),
 *   không bật global rate limit để tránh ảnh hưởng test concurrency.
 * - `refresh` & `logout` sẽ bổ sung ở `T-107`; `google` & `verify-email` ở Phase 3.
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
  @ApiUnauthorizedResponse({ description: 'Sai thông tin đăng nhập (INVALID_CREDENTIALS)' })
  @ApiTooManyRequestsResponse({ description: 'Vượt quá 10 request/phút/IP (TOO_MANY_REQUESTS)' })
  login(@Body() dto: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(dto);
  }
}
