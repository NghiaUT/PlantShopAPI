import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { type ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import * as bcrypt from 'bcryptjs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { getMetadataArgsStorage, type Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { sha256Hex } from '../../common/utils/crypto.util';
import { type User } from '../users/entities/user.entity';
import { type UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthUserSummaryDto, LoginResponseDto, RegisterResponseDto } from './dto/auth-response.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshToken } from './entities/refresh-token.entity';

function createMockUser(overrides: Partial<User> = {}): User {
  const now = new Date('2026-12-08T00:00:00.000Z');
  return {
    id: '10000000-0000-4000-8000-000000000002',
    email: 'customer@plantshop.vn',
    passwordHash: bcrypt.hashSync('PlantShop@123', 4),
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 0,
    isEmailVerified: false,
    emailVerifyTokenHash: null,
    emailVerifyExpiresAt: null,
    googleId: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function createConfigMock(): ConfigService {
  const env: Record<string, string> = {
    JWT_ACCESS_SECRET: 'test-access-secret',
    JWT_REFRESH_SECRET: 'test-refresh-secret',
    JWT_ACCESS_EXPIRES: '15m',
    JWT_REFRESH_EXPIRES: '1d',
  };
  return {
    getOrThrow: jest.fn((key: string) => env[key]),
  } as unknown as ConfigService;
}

async function expectAppError(
  fn: () => Promise<unknown>,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (error: unknown) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(AppException);
  const appError = caught as AppException;
  expect(appError.getStatus()).toBe(statusCode);
  expect(appError.errorCode).toBe(errorCode);
}

describe('Auth Entities & DTOs', () => {
  it('configures RefreshToken entity columns for SHA-256 token storage (NFR-005)', () => {
    const columns = getMetadataArgsStorage().columns.filter(
      (column) => column.target === RefreshToken,
    );
    const columnMap = new Map(columns.map((column) => [column.propertyName, column]));

    expect(columnMap.has('userId')).toBe(true);
    expect(columnMap.get('tokenHash')?.options.unique).toBe(true);
    expect(columnMap.get('tokenHash')?.options.length).toBe(64);
    expect(columnMap.has('expiresAt')).toBe(true);
    expect(columnMap.get('revokedAt')?.options.nullable).toBe(true);
  });

  it('normalizes and validates RegisterDto', () => {
    const valid = plainToInstance(RegisterDto, {
      email: '  Customer@PlantShop.VN  ',
      password: 'Password123',
      fullName: '  Nguyen Van An  ',
    });
    expect(valid.email).toBe('customer@plantshop.vn');
    expect(valid.fullName).toBe('Nguyen Van An');
    expect(validateSync(valid)).toHaveLength(0);

    const shortPassword = plainToInstance(RegisterDto, {
      email: 'customer@plantshop.vn',
      password: 'short',
      fullName: 'Nguyen Van An',
    });
    expect(validateSync(shortPassword).length).toBeGreaterThan(0);

    const tooLongPassword = plainToInstance(RegisterDto, {
      email: 'customer@plantshop.vn',
      password: 'a'.repeat(73),
      fullName: 'Nguyen Van An',
    });
    expect(validateSync(tooLongPassword).length).toBeGreaterThan(0);

    const blankFullName = plainToInstance(RegisterDto, {
      email: 'customer@plantshop.vn',
      password: 'Password123',
      fullName: '   ',
    });
    expect(validateSync(blankFullName).length).toBeGreaterThan(0);
  });

  it('normalizes and validates LoginDto', () => {
    const valid = plainToInstance(LoginDto, {
      email: '  Admin@PlantShop.VN ',
      password: 'Password123',
    });
    expect(valid.email).toBe('admin@plantshop.vn');
    expect(validateSync(valid)).toHaveLength(0);

    const emptyPassword = plainToInstance(LoginDto, {
      email: 'admin@plantshop.vn',
      password: '',
    });
    expect(validateSync(emptyPassword).length).toBeGreaterThan(0);
  });

  it('instantiates RegisterResponseDto, AuthUserSummaryDto, and LoginResponseDto', () => {
    const registerDto = new RegisterResponseDto();
    registerDto.id = '10000000-0000-4000-8000-000000000002';
    registerDto.email = 'customer@plantshop.vn';
    registerDto.fullName = 'Nguyen Van An';
    registerDto.role = UserRole.CUSTOMER;
    registerDto.greenPoints = 0;
    registerDto.isEmailVerified = false;

    const summary = new AuthUserSummaryDto();
    summary.id = registerDto.id;
    summary.email = registerDto.email;
    summary.fullName = registerDto.fullName;
    summary.role = UserRole.CUSTOMER;

    const loginDto = new LoginResponseDto();
    loginDto.accessToken = 'access.jwt.token';
    loginDto.refreshToken = 'refresh.jwt.token';
    loginDto.user = summary;

    expect(registerDto.role).toBe(UserRole.CUSTOMER);
    expect(loginDto.user.email).toBe('customer@plantshop.vn');
  });
});

describe('AuthService', () => {
  const setup = () => {
    const usersService = {
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      createCustomer: jest.fn<
        Promise<User>,
        [{ email: string; fullName: string; passwordHash: string }]
      >(),
    };
    const refreshTokenRepository = {
      create: jest.fn((data: Partial<RefreshToken>) => data as RefreshToken),
      save: jest.fn((entity: RefreshToken) => Promise.resolve(entity)),
    };
    const jwtService = new JwtService();
    const configService = createConfigMock();
    const service = new AuthService(
      usersService as unknown as UsersService,
      refreshTokenRepository as unknown as Repository<RefreshToken>,
      jwtService,
      configService,
    );
    return { service, usersService, refreshTokenRepository, jwtService };
  };

  it('register normalizes email, hashes password with bcryptjs, and returns 6 fields', async () => {
    const { service, usersService } = setup();
    const createdUser = createMockUser({ email: 'newuser@plantshop.vn' });
    usersService.findByEmail.mockResolvedValue(null);
    usersService.createCustomer.mockResolvedValue(createdUser);

    const result = await service.register({
      email: '  NewUser@PlantShop.VN  ',
      password: 'PlantShop@123',
      fullName: '  Nguyen Van An  ',
    });

    expect(usersService.findByEmail).toHaveBeenCalledWith('newuser@plantshop.vn');
    expect(usersService.createCustomer).toHaveBeenCalledTimes(1);
    const createArg = usersService.createCustomer.mock.calls[0][0];
    expect(createArg.email).toBe('newuser@plantshop.vn');
    expect(createArg.fullName).toBe('Nguyen Van An');
    expect(await bcrypt.compare('PlantShop@123', createArg.passwordHash)).toBe(true);

    expect(result).toEqual({
      id: createdUser.id,
      email: 'newuser@plantshop.vn',
      fullName: createdUser.fullName,
      role: UserRole.CUSTOMER,
      greenPoints: 0,
      isEmailVerified: false,
    });
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('accessToken');
    expect(result).not.toHaveProperty('refreshToken');
  });

  it('register throws AppException (409 EMAIL_ALREADY_EXISTS) when email already exists', async () => {
    const { service, usersService } = setup();
    usersService.findByEmail.mockResolvedValue(createMockUser());

    await expectAppError(
      () =>
        service.register({
          email: 'customer@plantshop.vn',
          password: 'PlantShop@123',
          fullName: 'Nguyen Van An',
        }),
      HttpStatus.CONFLICT,
      ERROR_CODES.EMAIL_ALREADY_EXISTS,
    );
    expect(usersService.createCustomer).not.toHaveBeenCalled();
  });

  it('register propagates AppException (409 EMAIL_ALREADY_EXISTS) on concurrent duplicate insert', async () => {
    const { service, usersService } = setup();
    usersService.findByEmail.mockResolvedValue(null);
    usersService.createCustomer.mockRejectedValue(
      new AppException({
        statusCode: HttpStatus.CONFLICT,
        errorCode: ERROR_CODES.EMAIL_ALREADY_EXISTS,
        message: 'Email already exists',
      }),
    );

    await expectAppError(
      () =>
        service.register({
          email: 'customer@plantshop.vn',
          password: 'PlantShop@123',
          fullName: 'Nguyen Van An',
        }),
      HttpStatus.CONFLICT,
      ERROR_CODES.EMAIL_ALREADY_EXISTS,
    );
  });

  it('login throws AppException (401 INVALID_CREDENTIALS) when user is not found or OAuth user', async () => {
    const { service, usersService } = setup();
    usersService.findByEmailWithPassword.mockResolvedValueOnce(null);

    await expectAppError(
      () => service.login({ email: 'missing@plantshop.vn', password: 'PlantShop@123' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );

    usersService.findByEmailWithPassword.mockResolvedValueOnce(
      createMockUser({ passwordHash: null, googleId: 'google-sub-1' }),
    );
    await expectAppError(
      () => service.login({ email: 'oauth@plantshop.vn', password: 'PlantShop@123' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  });

  it('login throws AppException (401 INVALID_CREDENTIALS) when password does not match', async () => {
    const { service, usersService } = setup();
    usersService.findByEmailWithPassword.mockResolvedValue(createMockUser());

    await expectAppError(
      () => service.login({ email: 'customer@plantshop.vn', password: 'WrongPassword123' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_CREDENTIALS,
    );
  });

  it('login signs token pair and persists SHA-256 refreshToken hash in refresh_tokens', async () => {
    const { service, usersService, refreshTokenRepository } = setup();
    const user = createMockUser();
    usersService.findByEmailWithPassword.mockResolvedValue(user);

    const result = await service.login({
      email: '  Customer@PlantShop.VN ',
      password: 'PlantShop@123',
    });

    expect(usersService.findByEmailWithPassword).toHaveBeenCalledWith('customer@plantshop.vn');
    expect(result.accessToken).toEqual(expect.any(String));
    expect(result.refreshToken).toEqual(expect.any(String));
    expect(result.user).toEqual({
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
    });

    expect(refreshTokenRepository.create).toHaveBeenCalledWith({
      userId: user.id,
      tokenHash: sha256Hex(result.refreshToken),
      expiresAt: expect.any(Date) as Date,
      revokedAt: null,
    });
    expect(refreshTokenRepository.save).toHaveBeenCalledTimes(1);
  });

  it('issueTokenPair signs accessToken and refreshToken with unique jti and refreshExpiresAt', async () => {
    const { service, jwtService } = setup();
    const user = createMockUser();

    const first = await service.issueTokenPair(user);
    const second = await service.issueTokenPair(user);

    const accessPayload = await jwtService.verifyAsync<{
      sub: string;
      email: string;
      role: UserRole;
    }>(first.accessToken, { secret: 'test-access-secret' });
    expect(accessPayload.sub).toBe(user.id);
    expect(accessPayload.email).toBe(user.email);
    expect(accessPayload.role).toBe(user.role);

    const refreshPayload = await jwtService.verifyAsync<{
      sub: string;
      jti: string;
      exp: number;
    }>(first.refreshToken, { secret: 'test-refresh-secret' });
    expect(refreshPayload.sub).toBe(user.id);
    expect(refreshPayload.jti).toEqual(expect.any(String));
    expect(first.refreshExpiresAt.getTime()).toBe(refreshPayload.exp * 1000);
    expect(first.refreshToken).not.toBe(second.refreshToken);
  });
});

describe('AuthController', () => {
  it('marks register and login with @Public() and local ThrottlerGuard, and delegates to AuthService', async () => {
    const authService = {
      register: jest.fn().mockResolvedValue({ id: 'u1' }),
      login: jest.fn().mockResolvedValue({ accessToken: 'a', refreshToken: 'r' }),
    };
    const controller = new AuthController(authService as unknown as AuthService);

    for (const methodName of ['register', 'login'] as const) {
      const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, methodName)
        ?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([ThrottlerGuard]);
    }

    const regDto = { email: 'a@b.com', password: 'Password123', fullName: 'Test User' };
    await controller.register(regDto);
    expect(authService.register).toHaveBeenCalledWith(regDto);

    const loginDto = { email: 'a@b.com', password: 'Password123' };
    await controller.login(loginDto);
    expect(authService.login).toHaveBeenCalledWith(loginDto);
  });
});
