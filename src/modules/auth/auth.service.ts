import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { type User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { type LoginResponseDto, type RegisterResponseDto } from './dto/auth-response.dto';
import { type LoginDto } from './dto/login.dto';
import { type RegisterDto } from './dto/register.dto';
import { RefreshToken } from './entities/refresh-token.entity';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { sha256Hex } from '../../common/utils/crypto.util';
import { JwtUserPayload } from '../../common/decorators/current-user.decorator';

export interface IssuedTokenPair {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

/**
 * Service xác thực (`T-106`, `FR-002`, `FR-003`, `BR-025`, `ADR-002`).
 * (`refresh`, `logout` và Cron dọn token sẽ triển khai ở `T-107`.)
 */
@Injectable()
export class AuthService {
  private readonly SALT_ROUNDS = 10;
  constructor(
    private readonly usersService: UsersService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Đăng ký tài khoản `CUSTOMER` bằng email & mật khẩu (`POST /api/v1/auth/register`).
   */
  async register(dto: RegisterDto): Promise<RegisterResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const existUser = await this.usersService.findByEmail(email);
    if (existUser)
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message: 'Email already exists',
      });
    const passwordHash = await bcrypt.hash(dto.password, this.SALT_ROUNDS);
    // Lỗi đã được catch ở createCustomer
    const newUser = await this.usersService.createCustomer({
      email,
      fullName: dto.fullName.trim(),
      passwordHash,
    });
    return {
      id: newUser.id,
      email,
      fullName: newUser.fullName,
      role: newUser.role,
      greenPoints: newUser.greenPoints,
      isEmailVerified: newUser.isEmailVerified,
    };
  }

  /**
   * Đăng nhập bằng email & mật khẩu (`POST /api/v1/auth/login`).
   */
  async login(dto: LoginDto): Promise<LoginResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.usersService.findByEmailWithPassword(email);
    if (!user || !user.passwordHash)
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid credentials',
      });
    if (!(await bcrypt.compare(dto.password, user.passwordHash)))
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid credentials',
      });
    const { accessToken, refreshToken, refreshExpiresAt } = await this.issueTokenPair(user);
    const refresh = this.refreshTokenRepository.create({
      userId: user.id,
      tokenHash: sha256Hex(refreshToken),
      expiresAt: refreshExpiresAt,
      revokedAt: null,
    });
    await this.refreshTokenRepository.save(refresh);

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role },
    };
  }

  /**
   * Helper ký cặp `accessToken` (`15m`) và `refreshToken` (`1d`) — tái sử dụng cho `T-107` (`refresh`).
   */
  async issueTokenPair(user: Pick<User, 'id' | 'email' | 'role'>): Promise<IssuedTokenPair> {
    const payload: JwtUserPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      expiresIn: this.configService.getOrThrow<JwtSignOptions['expiresIn']>('JWT_ACCESS_EXPIRES'),
    });

    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id },
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn:
          this.configService.getOrThrow<JwtSignOptions['expiresIn']>('JWT_REFRESH_EXPIRES'),
        jwtid: randomUUID(), // Chống trùng token hash nếu đăng nhập 2 lần cùng 1 giây
      },
    );
    const decodedRefresh = this.jwtService.decode<{ exp?: number }>(refreshToken);
    if (typeof decodedRefresh?.exp !== 'number') {
      throw new AppException({
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Failed to decode refresh token expiration',
      });
    }
    const refreshExpiresAt = new Date(decodedRefresh.exp * 1000);
    return { accessToken, refreshToken, refreshExpiresAt };
  }
}
