import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import {
  type LoginResponseDto,
  type LogoutResponseDto,
  type RefreshResponseDto,
  type RegisterResponseDto,
} from './dto/auth-response.dto';
import { type GoogleLoginDto } from './dto/google-login.dto';
import { type LoginDto } from './dto/login.dto';
import { type RefreshTokenDto } from './dto/refresh-token.dto';
import { type RegisterDto } from './dto/register.dto';
import { RefreshToken } from './entities/refresh-token.entity';
import { GoogleTokenVerifierService } from './services/google-token-verifier.service';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { UserRole } from '../../common/enums/database.enums';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { sha256Hex } from '../../common/utils/crypto.util';
import { isUniqueKeyViolation } from '../../common/utils/postgres-errors.util';
import { JwtUserPayload } from '../../common/decorators/current-user.decorator';

export interface IssuedTokenPair {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

type RefreshTxResult =
  { status: 'ROTATED'; tokens: RefreshResponseDto } | { status: 'REUSE_DETECTED' };

/**
 * Service xác thực (`T-106`, `FR-002`, `FR-003`, `BR-025`, `ADR-002`).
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
    private readonly dataSource: DataSource,
    private readonly googleTokenVerifierService: GoogleTokenVerifierService,
  ) {}

  /**
   * Đăng ký tài khoản `CUSTOMER` bằng email & mật khẩu (`POST /api/v1/auth/register`).
   */
  async register(dto: RegisterDto): Promise<RegisterResponseDto> {
    const existUser = await this.usersService.findByEmail(dto.email);
    if (existUser)
      throw new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message: 'Email already exists',
      });
    const passwordHash = await bcrypt.hash(dto.password, this.SALT_ROUNDS);
    // Lỗi đã được catch ở createCustomer
    const newUser = await this.usersService.createCustomer({
      email: dto.email,
      fullName: dto.fullName.trim(),
      passwordHash,
    });
    return {
      id: newUser.id,
      email: newUser.email,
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
   * Đăng nhập bằng Google OAuth 2.0 (`POST /api/v1/auth/google`, `T-302`, `FR-007`, `BR-027`, `ADR-014`).
   */
  async loginWithGoogle(dto: GoogleLoginDto): Promise<LoginResponseDto> {
    const profile = await this.googleTokenVerifierService.verifyIdToken(dto.idToken);
    if (profile.emailVerified !== true) {
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED,
        message: 'Google email is not verified',
      });
    }

    const email = profile.email.trim().toLowerCase();
    const fullName = this.resolveGoogleFullName(profile.name, email);

    return this.dataSource.transaction(async (manager) => {
      const userRepo = manager.getRepository(User);
      const refreshRepo = manager.getRepository(RefreshToken);

      let user = await userRepo.findOne({ where: { googleId: profile.sub } });

      if (!user) {
        const existingUser = await userRepo
          .createQueryBuilder('user')
          .setLock('pessimistic_write')
          .where('user.email = :email', { email })
          .getOne();

        if (!existingUser) {
          try {
            user = await userRepo.save(
              userRepo.create({
                email,
                passwordHash: null,
                fullName,
                role: UserRole.CUSTOMER,
                greenPoints: 0,
                isEmailVerified: true,
                emailVerifyTokenHash: null,
                emailVerifyExpiresAt: null,
                googleId: profile.sub,
              }),
            );
          } catch (error) {
            if (isUniqueKeyViolation(error)) {
              throw new AppException({
                statusCode: HttpStatus.CONFLICT,
                errorCode: ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT,
                message: 'Google account conflict',
              });
            }
            throw error;
          }
        } else if (!existingUser.isEmailVerified) {
          // Chống pre-hijacking (BR-027, ADR-014): thu hồi toàn bộ phiên cũ và xóa password/verify token
          await manager
            .createQueryBuilder()
            .update(RefreshToken)
            .set({ revokedAt: () => 'NOW()' })
            .where('user_id = :userId', { userId: existingUser.id })
            .andWhere('revoked_at IS NULL')
            .execute();

          await userRepo.update(
            { id: existingUser.id },
            {
              passwordHash: null,
              emailVerifyTokenHash: null,
              emailVerifyExpiresAt: null,
              googleId: profile.sub,
              isEmailVerified: true,
            },
          );
          user = existingUser;
        } else {
          if (existingUser.googleId && existingUser.googleId !== profile.sub) {
            throw new AppException({
              statusCode: HttpStatus.CONFLICT,
              errorCode: ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT,
              message: 'Email is already linked to another Google account',
            });
          }

          await userRepo.update({ id: existingUser.id }, { googleId: profile.sub });
          user = existingUser;
        }
      }

      const { accessToken, refreshToken, refreshExpiresAt } = await this.issueTokenPair(user);
      await refreshRepo.save(
        refreshRepo.create({
          userId: user.id,
          tokenHash: sha256Hex(refreshToken),
          expiresAt: refreshExpiresAt,
          revokedAt: null,
        }),
      );

      return {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          role: user.role,
        },
      };
    });
  }

  private resolveGoogleFullName(name: string | null, email: string): string {
    const trimmedName = name?.trim() ?? '';
    if (trimmedName.length >= 2) {
      return trimmedName.slice(0, 100);
    }

    const localPart = (email.split('@')[0] ?? '').trim();
    if (localPart.length >= 2) {
      return localPart.slice(0, 100);
    }

    return 'Google User';
  }

  /**
   * Xoay vòng Refresh Token nguyên tử & phát hiện tái sử dụng (`POST /api/v1/auth/refresh`, `FR-004`, `NFR-005`).
   */
  async refresh(dto: RefreshTokenDto): Promise<RefreshResponseDto> {
    const tokenHash = sha256Hex(dto.refreshToken);
    const txResult = await this.dataSource.transaction<RefreshTxResult>(async (manager) => {
      const userRepo = manager.getRepository(User);
      const refreshRepo = manager.getRepository(RefreshToken);

      const claimResult = await manager
        .createQueryBuilder()
        .update(RefreshToken)
        .set({ revokedAt: () => 'NOW()' })
        .where('token_hash = :tokenHash', { tokenHash })
        .andWhere('revoked_at IS NULL')
        .andWhere('expires_at > NOW()')
        .returning('id, user_id')
        .execute();
      if (claimResult.affected === 1) {
        // Trường hợp Refresh Token không hợp lệ hoặc là request đầu tiên commit thành công
        const rows = claimResult.raw as Array<{ id: string; user_id: string }>;
        const userId = rows[0]?.user_id;
        if (!userId) {
          throw new AppException({
            statusCode: HttpStatus.UNAUTHORIZED,
            errorCode: ERROR_CODES.INVALID_REFRESH_TOKEN,
            message: 'Invalid Refresh Token',
          });
        }
        const user = await userRepo.findOne({ where: { id: userId } });
        if (!user) {
          throw new AppException({
            statusCode: HttpStatus.UNAUTHORIZED,
            errorCode: ERROR_CODES.INVALID_REFRESH_TOKEN,
            message: 'Invalid Refresh Token',
          });
        }
        const { accessToken, refreshToken, refreshExpiresAt } = await this.issueTokenPair(user);
        // Lưu refresh token mới
        await refreshRepo.save(
          refreshRepo.create({
            userId: user.id,
            tokenHash: sha256Hex(refreshToken),
            expiresAt: refreshExpiresAt,
            revokedAt: null,
          }),
        );

        return { status: 'ROTATED' as const, tokens: { accessToken, refreshToken } };
      }
      // Tình huống refresh token trước đó đã được sử dụng -> token reuse detect.
      const existingRefreshToken = await refreshRepo.findOne({ where: { tokenHash } });
      if (existingRefreshToken && existingRefreshToken.revokedAt !== null) {
        // Detect được reuse hoặc thua race. -> Thu hồi toàn bộ phiên
        // UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = :userId AND revoked_at IS NULL
        await manager
          .createQueryBuilder()
          .update(RefreshToken)
          .set({ revokedAt: () => 'NOW()' })
          .where('user_id = :userId', { userId: existingRefreshToken.userId })
          .andWhere('revoked_at IS NULL')
          .execute();
        // Lỗi sẽ được throw ngoài transaction
        return { status: 'REUSE_DETECTED' };
      }

      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.INVALID_REFRESH_TOKEN,
        message: 'Invalid Refresh Token',
      });
    });

    if (txResult.status === 'REUSE_DETECTED')
      throw new AppException({
        statusCode: HttpStatus.UNAUTHORIZED,
        errorCode: ERROR_CODES.TOKEN_REUSE_DETECTED,
        message: 'Token reuse detected',
      });
    return txResult.tokens;
  }

  /**
   * Đăng xuất idempotent (`POST /api/v1/auth/logout`, `FR-005`, `NFR-005`).
   */
  async logout(dto: RefreshTokenDto): Promise<LogoutResponseDto> {
    const tokenHash = sha256Hex(dto.refreshToken);
    await this.refreshTokenRepository.delete({ tokenHash });
    return { loggedOut: true };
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
