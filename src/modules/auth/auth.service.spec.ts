import 'reflect-metadata';
import { HttpStatus, Logger } from '@nestjs/common';
import { GUARDS_METADATA, HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { type ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ThrottlerGuard } from '@nestjs/throttler';
import * as bcrypt from 'bcryptjs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { OAuth2Client, type LoginTicket } from 'google-auth-library';
import * as nodemailer from 'nodemailer';
import {
  getMetadataArgsStorage,
  QueryFailedError,
  type DataSource,
  type Repository,
} from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { sha256Hex } from '../../common/utils/crypto.util';
import { User } from '../users/entities/user.entity';
import { type UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import {
  AuthUserSummaryDto,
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
import { RefreshToken } from './entities/refresh-token.entity';
import { EmailVerificationMailerService } from './services/email-verification-mailer.service';
import { GoogleTokenVerifierService } from './services/google-token-verifier.service';
import { RefreshTokenCleanupJob } from './jobs/refresh-token-cleanup.job';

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

    const tooLongPassword = plainToInstance(LoginDto, {
      email: 'admin@plantshop.vn',
      password: 'a'.repeat(73),
    });
    expect(validateSync(tooLongPassword).length).toBeGreaterThan(0);

    const tooLongEmail = plainToInstance(LoginDto, {
      email: `${'a'.repeat(245)}@plantshop.vn`,
      password: 'Password123',
    });
    expect(validateSync(tooLongEmail).length).toBeGreaterThan(0);
  });

  it('instantiates RegisterResponseDto, AuthUserSummaryDto, LoginResponseDto and RefreshResponseDto', () => {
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

    const refreshDto = plainToInstance(RefreshTokenDto, { refreshToken: 'raw.refresh.token' });
    expect(validateSync(refreshDto)).toHaveLength(0);
    expect(
      validateSync(plainToInstance(RefreshTokenDto, { refreshToken: '' })).length,
    ).toBeGreaterThan(0);

    const refreshRes = new RefreshResponseDto();
    refreshRes.accessToken = 'new.access';
    refreshRes.refreshToken = 'new.refresh';
    expect(refreshRes.refreshToken).toBe('new.refresh');

    const logoutRes = new LogoutResponseDto();
    logoutRes.loggedOut = true;
    expect(logoutRes.loggedOut).toBe(true);
  });
});

type UpdateSetArg = Record<string, () => string>;

interface QueryBuilderMock {
  update: jest.Mock<QueryBuilderMock, [unknown]>;
  set: jest.Mock<QueryBuilderMock, [UpdateSetArg]>;
  where: jest.Mock<QueryBuilderMock, [string, Record<string, unknown>?]>;
  andWhere: jest.Mock<QueryBuilderMock, [string, Record<string, unknown>?]>;
  returning: jest.Mock<QueryBuilderMock, [string | string[]]>;
  delete: jest.Mock<QueryBuilderMock, []>;
  from: jest.Mock<QueryBuilderMock, [unknown]>;
  execute: jest.Mock<Promise<{ affected?: number; raw?: unknown }>, []>;
}

function createQueryBuilderMock(): QueryBuilderMock {
  const qb: QueryBuilderMock = {
    update: jest.fn<QueryBuilderMock, [unknown]>(),
    set: jest.fn<QueryBuilderMock, [UpdateSetArg]>(),
    where: jest.fn<QueryBuilderMock, [string, Record<string, unknown>?]>(),
    andWhere: jest.fn<QueryBuilderMock, [string, Record<string, unknown>?]>(),
    returning: jest.fn<QueryBuilderMock, [string | string[]]>(),
    delete: jest.fn<QueryBuilderMock, []>(),
    from: jest.fn<QueryBuilderMock, [unknown]>(),
    execute: jest.fn<Promise<{ affected?: number; raw?: unknown }>, []>(),
  };
  qb.update.mockReturnValue(qb);
  qb.set.mockReturnValue(qb);
  qb.where.mockReturnValue(qb);
  qb.andWhere.mockReturnValue(qb);
  qb.returning.mockReturnValue(qb);
  qb.delete.mockReturnValue(qb);
  qb.from.mockReturnValue(qb);
  return qb;
}

interface RefreshTxSetup {
  userRepo: { findOne: jest.Mock<Promise<User | null>, [unknown]> };
  refreshRepo: {
    create: jest.Mock<RefreshToken, [Partial<RefreshToken>]>;
    save: jest.Mock<Promise<RefreshToken>, [RefreshToken]>;
    findOne: jest.Mock<Promise<RefreshToken | null>, [unknown]>;
  };
  manager: {
    getRepository: jest.Mock<unknown, [unknown]>;
    createQueryBuilder: jest.Mock<QueryBuilderMock, []>;
  };
  txState: { committed: boolean };
}

function setupRefreshTx(
  dataSource: { transaction: jest.Mock },
  qbQueue: QueryBuilderMock[],
): RefreshTxSetup {
  const userRepo = {
    findOne: jest.fn<Promise<User | null>, [unknown]>(),
  };
  const refreshRepo = {
    create: jest.fn<RefreshToken, [Partial<RefreshToken>]>(
      (data: Partial<RefreshToken>) => data as RefreshToken,
    ),
    save: jest.fn<Promise<RefreshToken>, [RefreshToken]>((entity: RefreshToken) =>
      Promise.resolve(entity),
    ),
    findOne: jest.fn<Promise<RefreshToken | null>, [unknown]>(),
  };
  const manager = {
    getRepository: jest.fn<unknown, [unknown]>((entity: unknown) =>
      entity === User ? userRepo : refreshRepo,
    ),
    createQueryBuilder: jest.fn<QueryBuilderMock, []>(() => {
      const nextQb = qbQueue.shift();
      if (!nextQb) {
        throw new Error('Unexpected createQueryBuilder() call');
      }
      return nextQb;
    }),
  };
  const txState = { committed: false };
  dataSource.transaction.mockImplementation(
    async (cb: (entityManager: typeof manager) => Promise<unknown>) => {
      const result = await cb(manager);
      txState.committed = true;
      return result;
    },
  );
  return { userRepo, refreshRepo, manager, txState };
}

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
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const dataSource = {
      transaction: jest.fn(),
    };
    const jwtService = new JwtService();
    const configService = createConfigMock();
    const googleTokenVerifierService = {
      verifyIdToken: jest.fn(),
    } as unknown as GoogleTokenVerifierService;
    const emailVerificationMailerService = {
      sendVerificationEmail: jest.fn(),
    } as unknown as EmailVerificationMailerService;
    const service = new AuthService(
      usersService as unknown as UsersService,
      refreshTokenRepository as unknown as Repository<RefreshToken>,
      jwtService,
      configService,
      dataSource as unknown as DataSource,
      googleTokenVerifierService,
      emailVerificationMailerService,
    );
    return {
      service,
      usersService,
      refreshTokenRepository,
      dataSource,
      jwtService,
      googleTokenVerifierService,
    };
  };

  it('register hashes password with bcryptjs, delegates to UsersService, and returns 6 fields', async () => {
    const { service, usersService } = setup();
    const createdUser = createMockUser({ email: 'newuser@plantshop.vn' });
    usersService.findByEmail.mockResolvedValue(null);
    usersService.createCustomer.mockResolvedValue(createdUser);

    const result = await service.register({
      email: 'newuser@plantshop.vn',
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
      email: createdUser.email,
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
      refresh: jest.fn().mockResolvedValue({ accessToken: 'a2', refreshToken: 'r2' }),
      logout: jest.fn().mockResolvedValue({ loggedOut: true }),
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

    for (const methodName of ['refresh', 'logout'] as const) {
      const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, methodName)
        ?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();
    }

    await controller.refresh({ refreshToken: 'raw.r' });
    expect(authService.refresh).toHaveBeenCalledWith({ refreshToken: 'raw.r' });

    await controller.logout({ refreshToken: 'raw.r' });
    expect(authService.logout).toHaveBeenCalledWith({ refreshToken: 'raw.r' });
  });
});

describe('T-107 RefreshTokenCleanupJob & AuthService', () => {
  const setupAuth = () => {
    const usersService = {
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      createCustomer: jest.fn(),
    };
    const refreshTokenRepository = {
      create: jest.fn((data: Partial<RefreshToken>) => data as RefreshToken),
      save: jest.fn((entity: RefreshToken) => Promise.resolve(entity)),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const dataSource = {
      transaction: jest.fn(),
    };
    const jwtService = new JwtService();
    const configService = createConfigMock();
    const googleTokenVerifierService = {
      verifyIdToken: jest.fn(),
    } as unknown as GoogleTokenVerifierService;
    const emailVerificationMailerService = {
      sendVerificationEmail: jest.fn(),
    } as unknown as EmailVerificationMailerService;
    const service = new AuthService(
      usersService as unknown as UsersService,
      refreshTokenRepository as unknown as Repository<RefreshToken>,
      jwtService,
      configService,
      dataSource as unknown as DataSource,
      googleTokenVerifierService,
      emailVerificationMailerService,
    );
    return { service, refreshTokenRepository, dataSource, jwtService };
  };

  it('registers RefreshTokenCleanupJob with daily 03:00 cron schedule', () => {
    expect(RefreshTokenCleanupJob).toBeDefined();
    const handler = Object.getOwnPropertyDescriptor(
      RefreshTokenCleanupJob.prototype,
      'handleCleanup',
    )?.value as object;
    expect(Reflect.getMetadata('SCHEDULE_CRON_OPTIONS', handler)).toEqual({
      cronTime: '0 3 * * *',
    });
  });

  it('AuthService.refresh rotates token atomically (affected=1), saves new SHA-256 hash, and returns token pair', async () => {
    const { service, dataSource, jwtService } = setupAuth();
    const user = createMockUser();
    const claimQb = createQueryBuilderMock();
    claimQb.execute.mockResolvedValue({ affected: 1, raw: [{ id: 'rt-1', user_id: user.id }] });

    const { userRepo, refreshRepo, txState } = setupRefreshTx(dataSource, [claimQb]);
    userRepo.findOne.mockResolvedValue(user);

    const result = await service.refresh({ refreshToken: 'old.refresh.token' });

    expect(claimQb.update).toHaveBeenCalledWith(RefreshToken);
    const setArg = claimQb.set.mock.calls[0][0];
    expect(setArg.revokedAt()).toBe('NOW()');
    expect(claimQb.where).toHaveBeenCalledWith('token_hash = :tokenHash', {
      tokenHash: sha256Hex('old.refresh.token'),
    });
    expect(claimQb.andWhere).toHaveBeenNthCalledWith(1, 'revoked_at IS NULL');
    expect(claimQb.andWhere).toHaveBeenNthCalledWith(2, 'expires_at > NOW()');
    expect(claimQb.returning).toHaveBeenCalledWith('id, user_id');

    expect(userRepo.findOne).toHaveBeenCalledWith({ where: { id: user.id } });
    expect(refreshRepo.create).toHaveBeenCalledWith({
      userId: user.id,
      tokenHash: sha256Hex(result.refreshToken),
      expiresAt: expect.any(Date) as Date,
      revokedAt: null,
    });
    expect(refreshRepo.save).toHaveBeenCalledTimes(1);
    expect(result.refreshToken).not.toBe('old.refresh.token');

    const accessPayload = await jwtService.verifyAsync<{ sub: string; email: string }>(
      result.accessToken,
      { secret: 'test-access-secret' },
    );
    expect(accessPayload.sub).toBe(user.id);
    expect(accessPayload.email).toBe(user.email);

    const refreshPayload = await jwtService.verifyAsync<{ sub: string; jti: string }>(
      result.refreshToken,
      { secret: 'test-refresh-secret' },
    );
    expect(refreshPayload.sub).toBe(user.id);
    expect(refreshPayload.jti).toEqual(expect.any(String));
    expect(txState.committed).toBe(true);
  });

  it('AuthService.refresh throws 401 INVALID_REFRESH_TOKEN when user_id is missing or user is deleted (affected=1)', async () => {
    const { service, dataSource } = setupAuth();
    const user = createMockUser();

    const missingUserIdQb = createQueryBuilderMock();
    missingUserIdQb.execute.mockResolvedValue({ affected: 1, raw: [{ id: 'rt-1' }] });
    const txA = setupRefreshTx(dataSource, [missingUserIdQb]);

    await expectAppError(
      () => service.refresh({ refreshToken: 'old.refresh.token' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_REFRESH_TOKEN,
    );
    expect(txA.userRepo.findOne).not.toHaveBeenCalled();
    expect(txA.txState.committed).toBe(false);

    const deletedUserQb = createQueryBuilderMock();
    deletedUserQb.execute.mockResolvedValue({
      affected: 1,
      raw: [{ id: 'rt-1', user_id: user.id }],
    });
    const txB = setupRefreshTx(dataSource, [deletedUserQb]);
    txB.userRepo.findOne.mockResolvedValue(null);

    await expectAppError(
      () => service.refresh({ refreshToken: 'old.refresh.token' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_REFRESH_TOKEN,
    );
    expect(txB.userRepo.findOne).toHaveBeenCalledWith({ where: { id: user.id } });
    expect(txB.refreshRepo.save).not.toHaveBeenCalled();
    expect(txB.txState.committed).toBe(false);
  });

  it('AuthService.refresh revokes all active user sessions, commits transaction, then throws 401 TOKEN_REUSE_DETECTED', async () => {
    const { service, dataSource } = setupAuth();
    const user = createMockUser();
    const tokenHash = sha256Hex('reused.refresh.token');

    const claimQb = createQueryBuilderMock();
    claimQb.execute.mockResolvedValue({ affected: 0, raw: [] });
    const revokeAllQb = createQueryBuilderMock();
    revokeAllQb.execute.mockResolvedValue({ affected: 2 });

    const { refreshRepo, txState } = setupRefreshTx(dataSource, [claimQb, revokeAllQb]);
    refreshRepo.findOne.mockResolvedValue({
      id: 'rt-1',
      userId: user.id,
      tokenHash,
      expiresAt: new Date('2026-12-09T00:00:00.000Z'),
      revokedAt: new Date('2026-12-08T00:00:00.000Z'),
    } as RefreshToken);

    await expectAppError(
      () => service.refresh({ refreshToken: 'reused.refresh.token' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.TOKEN_REUSE_DETECTED,
    );

    expect(revokeAllQb.update).toHaveBeenCalledWith(RefreshToken);
    const setArg = revokeAllQb.set.mock.calls[0][0];
    expect(setArg.revokedAt()).toBe('NOW()');
    expect(revokeAllQb.where).toHaveBeenCalledWith('user_id = :userId', { userId: user.id });
    expect(revokeAllQb.andWhere).toHaveBeenCalledWith('revoked_at IS NULL');
    expect(revokeAllQb.execute).toHaveBeenCalledTimes(1);
    expect(txState.committed).toBe(true);
    expect(refreshRepo.save).not.toHaveBeenCalled();
  });

  it('AuthService.refresh throws 401 INVALID_REFRESH_TOKEN when token is missing or expired (affected=0, revokedAt=null)', async () => {
    const { service, dataSource } = setupAuth();
    const user = createMockUser();
    const tokenHash = sha256Hex('expired.or.missing.token');

    const claimQbA = createQueryBuilderMock();
    claimQbA.execute.mockResolvedValue({ affected: 0, raw: [] });
    const txA = setupRefreshTx(dataSource, [claimQbA]);
    txA.refreshRepo.findOne.mockResolvedValue(null);

    await expectAppError(
      () => service.refresh({ refreshToken: 'expired.or.missing.token' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_REFRESH_TOKEN,
    );
    expect(txA.manager.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(txA.txState.committed).toBe(false);

    const claimQbB = createQueryBuilderMock();
    claimQbB.execute.mockResolvedValue({ affected: 0, raw: [] });
    const txB = setupRefreshTx(dataSource, [claimQbB]);
    txB.refreshRepo.findOne.mockResolvedValue({
      id: 'rt-2',
      userId: user.id,
      tokenHash,
      revokedAt: null,
      expiresAt: new Date('2020-01-01T00:00:00.000Z'),
    } as RefreshToken);

    await expectAppError(
      () => service.refresh({ refreshToken: 'expired.or.missing.token' }),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.INVALID_REFRESH_TOKEN,
    );
    expect(txB.manager.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(txB.txState.committed).toBe(false);
  });

  it('AuthService.logout hard-deletes token by SHA-256 hash and returns { loggedOut: true } idempotently', async () => {
    const { service, refreshTokenRepository } = setupAuth();
    refreshTokenRepository.delete
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 });

    const first = await service.logout({ refreshToken: 'raw.refresh.token' });
    const second = await service.logout({ refreshToken: 'raw.refresh.token' });

    const expectedHash = sha256Hex('raw.refresh.token');
    expect(refreshTokenRepository.delete).toHaveBeenNthCalledWith(1, { tokenHash: expectedHash });
    expect(refreshTokenRepository.delete).toHaveBeenNthCalledWith(2, { tokenHash: expectedHash });
    expect(first).toEqual({ loggedOut: true });
    expect(second).toEqual({ loggedOut: true });
  });

  it('RefreshTokenCleanupJob.handleCleanup deletes expired tokens (> 7 days) and catches DB errors safely', async () => {
    const qb = createQueryBuilderMock();
    const repo = {
      createQueryBuilder: jest.fn(() => qb),
    };
    const job = new RefreshTokenCleanupJob(repo as unknown as Repository<RefreshToken>);

    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

    try {
      qb.execute.mockResolvedValueOnce({ affected: 3 }).mockResolvedValueOnce({});

      await job.handleCleanup();
      await job.handleCleanup();

      expect(qb.delete).toHaveBeenCalledTimes(2);
      expect(qb.from).toHaveBeenCalledWith(RefreshToken);
      expect(qb.where).toHaveBeenCalledWith("expires_at < NOW() - INTERVAL '7 days'");
      expect(qb.execute).toHaveBeenCalledTimes(2);
      expect(logSpy).toHaveBeenNthCalledWith(
        1,
        '[Refresh Cleanup] Số bản ghi đã xóa :3 bản ghi Refresh Token',
      );
      expect(logSpy).toHaveBeenNthCalledWith(
        2,
        '[Refresh Cleanup] Số bản ghi đã xóa :0 bản ghi Refresh Token',
      );

      const dbError = new Error('DB down');
      qb.execute.mockRejectedValueOnce(dbError).mockRejectedValueOnce('raw failure');

      await expect(job.handleCleanup()).resolves.toBeUndefined();
      await expect(job.handleCleanup()).resolves.toBeUndefined();

      expect(errorSpy).toHaveBeenNthCalledWith(1, 'Refresh token cleanup failed', dbError.stack);
      expect(errorSpy).toHaveBeenNthCalledWith(2, 'Refresh token cleanup failed', 'raw failure');
    } finally {
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });
});

describe('T-302 Google OAuth 2.0 (POST /auth/google)', () => {
  interface GoogleUserQueryBuilderMock {
    setLock: jest.Mock<GoogleUserQueryBuilderMock, ['pessimistic_write']>;
    where: jest.Mock<GoogleUserQueryBuilderMock, [string, Record<string, unknown>?]>;
    getOne: jest.Mock<Promise<User | null>, []>;
  }

  function createGoogleUserQbMock(result: User | null): GoogleUserQueryBuilderMock {
    const qb: GoogleUserQueryBuilderMock = {
      setLock: jest.fn<GoogleUserQueryBuilderMock, ['pessimistic_write']>(),
      where: jest.fn<GoogleUserQueryBuilderMock, [string, Record<string, unknown>?]>(),
      getOne: jest.fn<Promise<User | null>, []>().mockResolvedValue(result),
    };
    qb.setLock.mockReturnValue(qb);
    qb.where.mockReturnValue(qb);
    return qb;
  }

  function setupGoogleAuth() {
    const usersService = {
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      createCustomer: jest.fn(),
    };
    const refreshTokenRepository = {
      create: jest.fn((data: Partial<RefreshToken>) => data as RefreshToken),
      save: jest.fn((entity: RefreshToken) => Promise.resolve(entity)),
      delete: jest.fn(),
    };
    const dataSource = {
      transaction: jest.fn(),
    };
    const jwtService = new JwtService();
    const configService = createConfigMock();
    const verifyIdToken = jest.fn();
    const googleTokenVerifierService = {
      verifyIdToken,
    } as unknown as GoogleTokenVerifierService;
    const emailVerificationMailerService = {
      sendVerificationEmail: jest.fn(),
    } as unknown as EmailVerificationMailerService;

    const service = new AuthService(
      usersService as unknown as UsersService,
      refreshTokenRepository as unknown as Repository<RefreshToken>,
      jwtService,
      configService,
      dataSource as unknown as DataSource,
      googleTokenVerifierService,
      emailVerificationMailerService,
    );

    return {
      service,
      dataSource,
      jwtService,
      verifyIdToken,
    };
  }

  function setupGoogleTx(
    dataSource: { transaction: jest.Mock },
    options: {
      userByGoogleId?: User | null;
      existingByEmail?: User | null;
    } = {},
  ) {
    const userQb = createGoogleUserQbMock(options.existingByEmail ?? null);
    const revokeQb = createQueryBuilderMock();
    revokeQb.execute.mockResolvedValue({ affected: 1 });

    const userRepo = {
      findOne: jest
        .fn<Promise<User | null>, [unknown]>()
        .mockResolvedValue(options.userByGoogleId ?? null),
      create: jest.fn<User, [Partial<User>]>((data: Partial<User>) => ({
        ...createMockUser(),
        ...data,
        id: '10000000-0000-4000-8000-000000000099',
      })),
      save: jest.fn<Promise<User>, [User]>((entity: User) => Promise.resolve(entity)),
      update: jest
        .fn<Promise<{ affected?: number }>, [unknown, Partial<User>]>()
        .mockResolvedValue({
          affected: 1,
        }),
      createQueryBuilder: jest.fn<GoogleUserQueryBuilderMock, [string]>(() => userQb),
    };

    const refreshRepo = {
      create: jest.fn<RefreshToken, [Partial<RefreshToken>]>(
        (data: Partial<RefreshToken>) => data as RefreshToken,
      ),
      save: jest.fn<Promise<RefreshToken>, [RefreshToken]>((entity: RefreshToken) =>
        Promise.resolve(entity),
      ),
    };

    const manager = {
      getRepository: jest.fn<unknown, [unknown]>((entity: unknown) =>
        entity === User ? userRepo : refreshRepo,
      ),
      createQueryBuilder: jest.fn<QueryBuilderMock, []>(() => revokeQb),
    };

    const txState = { committed: false };
    dataSource.transaction.mockImplementation(
      async (cb: (entityManager: typeof manager) => Promise<unknown>) => {
        const result = await cb(manager);
        txState.committed = true;
        return result;
      },
    );

    return { userRepo, refreshRepo, userQb, revokeQb, txState };
  }

  describe('GoogleLoginDto validation', () => {
    it('accepts non-empty string idToken (FR-007)', () => {
      const dto = plainToInstance(GoogleLoginDto, {
        idToken: 'eyJhbGciOiJSUzI1NiIsImtpZCI6IjE2NzAyN2.payload.sig',
      });
      expect(validateSync(dto)).toHaveLength(0);
    });

    it('rejects missing or empty idToken and unexpected extra properties (NFR-003)', () => {
      expect(validateSync(plainToInstance(GoogleLoginDto, {})).length).toBeGreaterThan(0);
      expect(validateSync(plainToInstance(GoogleLoginDto, { idToken: '' })).length).toBeGreaterThan(
        0,
      );
      expect(
        validateSync(plainToInstance(GoogleLoginDto, { idToken: 12345 })).length,
      ).toBeGreaterThan(0);

      const withExtra = plainToInstance(GoogleLoginDto, {
        idToken: 'valid-token',
        role: UserRole.ADMIN,
      });
      expect(
        validateSync(withExtra, { whitelist: true, forbidNonWhitelisted: true }).length,
      ).toBeGreaterThan(0);
    });
  });

  describe('GoogleTokenVerifierService.verifyIdToken', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('verifies valid Google idToken and returns normalized profile (FR-007)', async () => {
      const configService = {
        get: jest.fn().mockReturnValue('  google-client-id-123  '),
      } as unknown as ConfigService;
      const verifier = new GoogleTokenVerifierService(configService);

      const verifySpy = jest.fn<Promise<LoginTicket>, [unknown]>();
      jest
        .spyOn(
          OAuth2Client.prototype as unknown as {
            verifyIdToken: (options: unknown) => Promise<LoginTicket>;
          },
          'verifyIdToken',
        )
        .mockImplementation((options: unknown) => verifySpy(options));

      verifySpy.mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-1',
          email: 'user@gmail.com',
          email_verified: true,
          name: 'Google User Name',
        }),
      } as unknown as LoginTicket);

      const profile = await verifier.verifyIdToken('valid-id-token');

      expect(verifySpy).toHaveBeenCalledWith({
        idToken: 'valid-id-token',
        audience: 'google-client-id-123',
      });
      expect(profile).toEqual({
        sub: 'google-sub-1',
        email: 'user@gmail.com',
        emailVerified: true,
        name: 'Google User Name',
      });

      verifySpy.mockResolvedValueOnce({
        getPayload: () => ({
          sub: 'google-sub-2',
          email: 'unverified@gmail.com',
        }),
      } as unknown as LoginTicket);

      const unverifiedProfile = await verifier.verifyIdToken('unverified-id-token');
      expect(unverifiedProfile).toEqual({
        sub: 'google-sub-2',
        email: 'unverified@gmail.com',
        emailVerified: false,
        name: null,
      });
    });

    it('reuses cached OAuth2Client when GOOGLE_CLIENT_ID is unchanged and creates new one when changed', async () => {
      let currentClientId = 'google-client-id-1';
      const configService = {
        get: jest.fn(() => currentClientId),
      } as unknown as ConfigService;
      const verifier = new GoogleTokenVerifierService(configService);

      const usedClients: unknown[] = [];
      jest
        .spyOn(
          OAuth2Client.prototype as unknown as {
            verifyIdToken: (options: unknown) => Promise<LoginTicket>;
          },
          'verifyIdToken',
        )
        .mockImplementation(function (this: unknown) {
          usedClients.push(this);
          return Promise.resolve({
            getPayload: () => ({
              sub: 'google-sub-cache',
              email: 'cache@gmail.com',
              email_verified: true,
              name: 'Cache User',
            }),
          } as unknown as LoginTicket);
        });

      await verifier.verifyIdToken('token-1');
      await verifier.verifyIdToken('token-2');
      currentClientId = 'google-client-id-2';
      await verifier.verifyIdToken('token-3');

      expect(usedClients).toHaveLength(3);
      expect(usedClients[0]).toBe(usedClients[1]);
      expect(usedClients[2]).not.toBe(usedClients[0]);
    });

    it('throws 500 INTERNAL_SERVER_ERROR when GOOGLE_CLIENT_ID is missing or empty', async () => {
      const missingConfig = {
        get: jest.fn().mockReturnValue(undefined),
      } as unknown as ConfigService;
      await expectAppError(
        () => new GoogleTokenVerifierService(missingConfig).verifyIdToken('token'),
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_SERVER_ERROR,
      );

      const blankConfig = {
        get: jest.fn().mockReturnValue('   '),
      } as unknown as ConfigService;
      await expectAppError(
        () => new GoogleTokenVerifierService(blankConfig).verifyIdToken('token'),
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_SERVER_ERROR,
      );
    });

    it('throws 401 UNAUTHORIZED when OAuth2Client verification fails or payload lacks sub/email', async () => {
      const configService = {
        get: jest.fn().mockReturnValue('google-client-id-123'),
      } as unknown as ConfigService;
      const verifier = new GoogleTokenVerifierService(configService);

      const verifySpy = jest.fn<Promise<LoginTicket>, [unknown]>();
      jest
        .spyOn(
          OAuth2Client.prototype as unknown as {
            verifyIdToken: (options: unknown) => Promise<LoginTicket>;
          },
          'verifyIdToken',
        )
        .mockImplementation((options: unknown) => verifySpy(options));

      verifySpy.mockRejectedValueOnce(new Error('Invalid token signature'));

      await expectAppError(
        () => verifier.verifyIdToken('bad-token'),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );

      verifySpy.mockResolvedValueOnce({
        getPayload: () => ({ sub: 'only-sub' }),
      } as unknown as LoginTicket);
      await expectAppError(
        () => verifier.verifyIdToken('no-email-token'),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );

      verifySpy.mockResolvedValueOnce({
        getPayload: () => ({ email: 'only-email@gmail.com' }),
      } as unknown as LoginTicket);
      await expectAppError(
        () => verifier.verifyIdToken('no-sub-token'),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );
    });
  });

  describe('AuthService.loginWithGoogle', () => {
    it('throws 401 GOOGLE_EMAIL_NOT_VERIFIED when emailVerified is false (FR-007, BR-027)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-1',
        email: 'user@gmail.com',
        emailVerified: false,
        name: 'User',
      });

      await expectAppError(
        () => service.loginWithGoogle({ idToken: 'unverified-token' }),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.GOOGLE_EMAIL_NOT_VERIFIED,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('logs in directly when user with matching googleId = sub already exists (BR-027)', async () => {
      const { service, dataSource, jwtService, verifyIdToken } = setupGoogleAuth();
      const existingGoogleUser = createMockUser({
        id: '10000000-0000-4000-8000-000000000010',
        email: 'linked@gmail.com',
        fullName: 'Linked User',
        googleId: 'google-sub-10',
        isEmailVerified: true,
        passwordHash: null,
      });

      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-10',
        email: 'linked@gmail.com',
        emailVerified: true,
        name: 'Linked User',
      });
      const { userRepo, refreshRepo, txState } = setupGoogleTx(dataSource, {
        userByGoogleId: existingGoogleUser,
      });

      const result = await service.loginWithGoogle({ idToken: 'valid-token' });

      expect(userRepo.findOne).toHaveBeenCalledWith({ where: { googleId: 'google-sub-10' } });
      expect(userRepo.createQueryBuilder).not.toHaveBeenCalled();
      expect(refreshRepo.save).toHaveBeenCalledTimes(1);
      const savedRefresh = refreshRepo.save.mock.calls[0][0];
      expect(savedRefresh.userId).toBe(existingGoogleUser.id);
      expect(savedRefresh.tokenHash).toBe(sha256Hex(result.refreshToken));
      expect(txState.committed).toBe(true);

      const accessPayload = jwtService.decode<{ sub: string; email: string; role: UserRole }>(
        result.accessToken,
      );
      expect(accessPayload.sub).toBe(existingGoogleUser.id);
      expect(result.user).toEqual({
        id: existingGoogleUser.id,
        email: 'linked@gmail.com',
        fullName: 'Linked User',
        role: UserRole.CUSTOMER,
      });
    });

    it('Branch 1: creates new CUSTOMER with passwordHash=null, googleId=sub, isEmailVerified=true and issues token pair (FR-007, BR-027)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-new',
        email: 'newgoogle@gmail.com',
        emailVerified: true,
        name: 'New Google User',
      });

      const { userRepo, userQb, refreshRepo, txState } = setupGoogleTx(dataSource, {
        userByGoogleId: null,
        existingByEmail: null,
      });

      const result = await service.loginWithGoogle({ idToken: 'new-user-token' });

      expect(userQb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(userQb.where).toHaveBeenCalledWith('user.email = :email', {
        email: 'newgoogle@gmail.com',
      });
      expect(userRepo.create).toHaveBeenCalledWith({
        email: 'newgoogle@gmail.com',
        passwordHash: null,
        fullName: 'New Google User',
        role: UserRole.CUSTOMER,
        greenPoints: 0,
        isEmailVerified: true,
        emailVerifyTokenHash: null,
        emailVerifyExpiresAt: null,
        googleId: 'google-sub-new',
      });
      expect(userRepo.save).toHaveBeenCalledTimes(1);
      expect(refreshRepo.save).toHaveBeenCalledTimes(1);
      expect(txState.committed).toBe(true);
      expect(result.user).toEqual({
        id: '10000000-0000-4000-8000-000000000099',
        email: 'newgoogle@gmail.com',
        fullName: 'New Google User',
        role: UserRole.CUSTOMER,
      });
    });

    it('Branch 1 race: retries once on PG 23505 (succeeds when concurrent login created same googleId, maps persistent 23505 to 409 GOOGLE_ACCOUNT_CONFLICT, and rethrows non-23505 immediately)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      const createdByConcurrentRequest = createMockUser({
        id: '10000000-0000-4000-8000-000000000088',
        email: 'race@gmail.com',
        fullName: 'Race User',
        googleId: 'google-sub-race',
        isEmailVerified: true,
        passwordHash: null,
      });
      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-race',
        email: 'race@gmail.com',
        emailVerified: true,
        name: 'Race User',
      });

      const pgUniqueErr = new QueryFailedError(
        'INSERT INTO users ...',
        [],
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );

      // Case 1: Attempt 1 hits PG 23505, retry finds user by googleId and succeeds
      const tx1Fail = setupGoogleTx(dataSource, { userByGoogleId: null, existingByEmail: null });
      tx1Fail.userRepo.save.mockRejectedValueOnce(pgUniqueErr);
      const tx1FailImpl = dataSource.transaction.getMockImplementation()!;

      const tx1Retry = setupGoogleTx(dataSource, {
        userByGoogleId: createdByConcurrentRequest,
      });
      const tx1RetryImpl = dataSource.transaction.getMockImplementation()!;

      dataSource.transaction
        .mockReset()
        .mockImplementationOnce(tx1FailImpl)
        .mockImplementationOnce(tx1RetryImpl);

      const retriedResult = await service.loginWithGoogle({ idToken: 'race-token' });
      expect(dataSource.transaction).toHaveBeenCalledTimes(2);
      expect(tx1Fail.txState.committed).toBe(false);
      expect(tx1Retry.txState.committed).toBe(true);
      expect(retriedResult.user.id).toBe(createdByConcurrentRequest.id);

      // Case 2: Both attempt 1 and retry hit PG 23505 -> 409 GOOGLE_ACCOUNT_CONFLICT
      const tx2Fail1 = setupGoogleTx(dataSource);
      tx2Fail1.userRepo.save.mockRejectedValueOnce(pgUniqueErr);
      const tx2Fail1Impl = dataSource.transaction.getMockImplementation()!;

      const tx2Fail2 = setupGoogleTx(dataSource);
      tx2Fail2.userRepo.save.mockRejectedValueOnce(pgUniqueErr);
      const tx2Fail2Impl = dataSource.transaction.getMockImplementation()!;

      dataSource.transaction
        .mockReset()
        .mockImplementationOnce(tx2Fail1Impl)
        .mockImplementationOnce(tx2Fail2Impl);

      await expectAppError(
        () => service.loginWithGoogle({ idToken: 'race-token-2' }),
        HttpStatus.CONFLICT,
        ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT,
      );
      expect(dataSource.transaction).toHaveBeenCalledTimes(2);

      // Case 3: Non-23505 error rethrows immediately without retry
      dataSource.transaction.mockClear();
      const tx3 = setupGoogleTx(dataSource);
      tx3.userRepo.save.mockRejectedValueOnce(new Error('connection lost'));
      await expect(service.loginWithGoogle({ idToken: 'err-token' })).rejects.toThrow(
        'connection lost',
      );
      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
    });

    it('Branch 2 (Anti Pre-Hijacking): clears passwordHash, emailVerifyTokenHash, emailVerifyExpiresAt, revokes all active refresh_tokens, links googleId=sub, sets isEmailVerified=true, and issues new token pair in 1 transaction (BR-027, ADR-014)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      const squatterUser = createMockUser({
        id: '10000000-0000-4000-8000-000000000020',
        email: 'victim@gmail.com',
        fullName: 'Victim User',
        passwordHash: 'attacker-password-hash',
        isEmailVerified: false,
        emailVerifyTokenHash: 'old-verify-token-hash',
        emailVerifyExpiresAt: new Date('2026-12-10T00:00:00.000Z'),
        googleId: null,
      });

      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-victim',
        email: 'victim@gmail.com',
        emailVerified: true,
        name: 'Victim Real Name',
      });
      const { userRepo, revokeQb, refreshRepo, txState } = setupGoogleTx(dataSource, {
        userByGoogleId: null,
        existingByEmail: squatterUser,
      });

      const result = await service.loginWithGoogle({ idToken: 'victim-token' });

      expect(revokeQb.update).toHaveBeenCalledWith(RefreshToken);
      const setArg = revokeQb.set.mock.calls[0][0];
      expect(setArg.revokedAt()).toBe('NOW()');
      expect(revokeQb.where).toHaveBeenCalledWith('user_id = :userId', {
        userId: squatterUser.id,
      });
      expect(revokeQb.andWhere).toHaveBeenCalledWith('revoked_at IS NULL');
      expect(revokeQb.execute).toHaveBeenCalledTimes(1);

      expect(userRepo.update).toHaveBeenCalledWith(
        { id: squatterUser.id },
        {
          passwordHash: null,
          emailVerifyTokenHash: null,
          emailVerifyExpiresAt: null,
          googleId: 'google-sub-victim',
          isEmailVerified: true,
        },
      );
      expect(refreshRepo.save).toHaveBeenCalledTimes(1);
      expect(txState.committed).toBe(true);
      expect(result.user.id).toBe(squatterUser.id);
    });

    it('Branch 3a: preserves passwordHash and links googleId=sub when verified email has googleId=null (BR-027)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      const verifiedUser = createMockUser({
        id: '10000000-0000-4000-8000-000000000030',
        email: 'verified@gmail.com',
        passwordHash: 'existing-bcrypt-hash',
        isEmailVerified: true,
        googleId: null,
      });

      verifyIdToken.mockResolvedValue({
        sub: 'google-sub-30',
        email: 'verified@gmail.com',
        emailVerified: true,
        name: 'Verified User',
      });
      const { userRepo, revokeQb, refreshRepo, txState } = setupGoogleTx(dataSource, {
        userByGoogleId: null,
        existingByEmail: verifiedUser,
      });

      const result = await service.loginWithGoogle({ idToken: 'verified-token' });

      expect(revokeQb.execute).not.toHaveBeenCalled();
      expect(userRepo.update).toHaveBeenCalledWith(
        { id: verifiedUser.id },
        { googleId: 'google-sub-30' },
      );
      expect(verifiedUser.passwordHash).toBe('existing-bcrypt-hash');
      expect(refreshRepo.save).toHaveBeenCalledTimes(1);
      expect(txState.committed).toBe(true);
      expect(result.user.id).toBe(verifiedUser.id);
    });

    it('Branch 3b: throws 409 GOOGLE_ACCOUNT_CONFLICT when verified email is already linked to a different googleId (BR-027, ADR-014)', async () => {
      const { service, dataSource, verifyIdToken } = setupGoogleAuth();
      const conflictUser = createMockUser({
        id: '10000000-0000-4000-8000-000000000040',
        email: 'conflict@gmail.com',
        isEmailVerified: true,
        googleId: 'existing-google-sub',
      });

      verifyIdToken.mockResolvedValue({
        sub: 'different-google-sub',
        email: 'conflict@gmail.com',
        emailVerified: true,
        name: 'Conflict User',
      });
      const { userRepo, refreshRepo, txState } = setupGoogleTx(dataSource, {
        userByGoogleId: null,
        existingByEmail: conflictUser,
      });

      await expectAppError(
        () => service.loginWithGoogle({ idToken: 'conflict-token' }),
        HttpStatus.CONFLICT,
        ERROR_CODES.GOOGLE_ACCOUNT_CONFLICT,
      );
      expect(userRepo.update).not.toHaveBeenCalled();
      expect(refreshRepo.save).not.toHaveBeenCalled();
      expect(txState.committed).toBe(false);
    });

    it.each([
      {
        caseName: 'trims and lowercases email and trims normal name',
        rawEmail: '  Mixed.Case@Gmail.COM  ',
        rawName: '  Nguyen Van Binh  ',
        expectedEmail: 'mixed.case@gmail.com',
        expectedFullName: 'Nguyen Van Binh',
      },
      {
        caseName: 'truncates fullName longer than 100 chars',
        rawEmail: 'longname@gmail.com',
        rawName: 'A'.repeat(120),
        expectedEmail: 'longname@gmail.com',
        expectedFullName: 'A'.repeat(100),
      },
      {
        caseName: 'falls back to email local-part when name is null or < 2 chars',
        rawEmail: 'plantlover@gmail.com',
        rawName: ' X ',
        expectedEmail: 'plantlover@gmail.com',
        expectedFullName: 'plantlover',
      },
      {
        caseName: 'falls back to "Google User" when both name and email local-part are < 2 chars',
        rawEmail: 'a@b.vn',
        rawName: null,
        expectedEmail: 'a@b.vn',
        expectedFullName: 'Google User',
      },
    ])(
      'normalizes email and derives fullName: $caseName',
      async ({ rawEmail, rawName, expectedEmail, expectedFullName }) => {
        const { service, dataSource, verifyIdToken } = setupGoogleAuth();
        verifyIdToken.mockResolvedValue({
          sub: 'google-sub-norm',
          email: rawEmail,
          emailVerified: true,
          name: rawName,
        });
        const { userRepo, userQb } = setupGoogleTx(dataSource, {
          userByGoogleId: null,
          existingByEmail: null,
        });

        await service.loginWithGoogle({ idToken: 'norm-token' });

        expect(userQb.where).toHaveBeenCalledWith('user.email = :email', {
          email: expectedEmail,
        });
        expect(userRepo.create).toHaveBeenCalledWith(
          expect.objectContaining({
            email: expectedEmail,
            fullName: expectedFullName,
          }),
        );
      },
    );
  });

  describe('AuthController.loginWithGoogle', () => {
    it('is marked @Public(), returns HTTP 200 without ThrottlerGuard, and delegates to AuthService.loginWithGoogle (FR-007, NFR-002)', async () => {
      const expectedResponse: LoginResponseDto = {
        accessToken: 'access.jwt',
        refreshToken: 'refresh.jwt',
        user: {
          id: '10000000-0000-4000-8000-000000000002',
          email: 'customer@plantshop.vn',
          fullName: 'Nguyen Van An',
          role: UserRole.CUSTOMER,
        },
      };
      const authService = {
        loginWithGoogle: jest.fn().mockResolvedValue(expectedResponse),
      };
      const controller = new AuthController(authService as unknown as AuthService);

      const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, 'loginWithGoogle')
        ?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(HttpStatus.OK);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();

      const dto: GoogleLoginDto = { idToken: 'google-id-token' };
      const result = await controller.loginWithGoogle(dto);
      expect(authService.loginWithGoogle).toHaveBeenCalledWith(dto);
      expect(result).toEqual(expectedResponse);
    });
  });
});

describe('T-303 Email Verification (POST /auth/verify-email/request & GET /auth/verify-email)', () => {
  interface VerifyEmailUserQbMock {
    where: jest.Mock<VerifyEmailUserQbMock, [string, Record<string, unknown>?]>;
    getOne: jest.Mock<Promise<User | null>, []>;
  }

  function createVerifyEmailUserQbMock(result: User | null): VerifyEmailUserQbMock {
    const qb: VerifyEmailUserQbMock = {
      where: jest.fn<VerifyEmailUserQbMock, [string, Record<string, unknown>?]>(),
      getOne: jest.fn<Promise<User | null>, []>().mockResolvedValue(result),
    };
    qb.where.mockReturnValue(qb);
    return qb;
  }

  function setupEmailVerification(
    options: {
      publicBaseUrl?: string;
      userByToken?: User | null;
    } = {},
  ) {
    const usersService = {
      findById: jest.fn<Promise<User | null>, [string]>(),
      findByEmail: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      createCustomer: jest.fn(),
    };
    const refreshTokenRepository = {
      create: jest.fn((data: Partial<RefreshToken>) => data as RefreshToken),
      save: jest.fn((entity: RefreshToken) => Promise.resolve(entity)),
      delete: jest.fn(),
    };
    const userQb = createVerifyEmailUserQbMock(options.userByToken ?? null);
    const userRepo = {
      update: jest
        .fn<Promise<{ affected?: number }>, [unknown, Partial<User>]>()
        .mockResolvedValue({ affected: 1 }),
      createQueryBuilder: jest.fn<VerifyEmailUserQbMock, [string]>(() => userQb),
    };
    const dataSource = {
      transaction: jest.fn(),
      getRepository: jest.fn<unknown, [unknown]>((entity: unknown) =>
        entity === User ? userRepo : refreshTokenRepository,
      ),
    };
    const env: Record<string, string> = {
      JWT_ACCESS_SECRET: 'test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret',
      JWT_ACCESS_EXPIRES: '15m',
      JWT_REFRESH_EXPIRES: '1d',
      PUBLIC_BASE_URL: options.publicBaseUrl ?? 'http://localhost:3000/',
    };
    const configService = {
      getOrThrow: jest.fn((key: string) => env[key]),
    } as unknown as ConfigService;
    const jwtService = new JwtService();
    const googleTokenVerifierService = {
      verifyIdToken: jest.fn(),
    } as unknown as GoogleTokenVerifierService;
    const sendVerificationEmail = jest.fn<
      Promise<void>,
      [{ to: string; fullName: string; verifyUrl: string }]
    >();
    sendVerificationEmail.mockResolvedValue(undefined);
    const emailVerificationMailerService = {
      sendVerificationEmail,
    } as unknown as EmailVerificationMailerService;

    const service = new AuthService(
      usersService as unknown as UsersService,
      refreshTokenRepository as unknown as Repository<RefreshToken>,
      jwtService,
      configService,
      dataSource as unknown as DataSource,
      googleTokenVerifierService,
      emailVerificationMailerService,
    );

    return {
      service,
      usersService,
      userRepo,
      userQb,
      dataSource,
      sendVerificationEmail,
    };
  }

  describe('VerifyEmailQueryDto validation', () => {
    it('should reject missing or empty token query parameter with VALIDATION_ERROR (FR-008)', () => {
      expect(validateSync(plainToInstance(VerifyEmailQueryDto, {})).length).toBeGreaterThan(0);
      expect(
        validateSync(plainToInstance(VerifyEmailQueryDto, { token: '' })).length,
      ).toBeGreaterThan(0);
      expect(
        validateSync(plainToInstance(VerifyEmailQueryDto, { token: 12345 })).length,
      ).toBeGreaterThan(0);

      const withExtra = plainToInstance(VerifyEmailQueryDto, {
        token: 'valid-token-value',
        extraField: 'unexpected',
      });
      expect(
        validateSync(withExtra, { whitelist: true, forbidNonWhitelisted: true }).length,
      ).toBeGreaterThan(0);
    });

    it('should accept a non-empty token string', () => {
      const dto = plainToInstance(VerifyEmailQueryDto, {
        token: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      });
      expect(validateSync(dto)).toHaveLength(0);

      const requestRes = new RequestVerifyEmailResponseDto();
      requestRes.sent = true;
      expect(requestRes.sent).toBe(true);

      const verifyRes = new VerifyEmailResponseDto();
      verifyRes.verified = true;
      expect(verifyRes.verified).toBe(true);
    });
  });

  describe('EmailVerificationMailerService.sendVerificationEmail', () => {
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it.each([
      { caseName: 'SMTP_HOST missing', host: undefined, port: 1025 },
      { caseName: 'SMTP_HOST blank', host: '   ', port: 1025 },
      { caseName: 'SMTP_PORT missing', host: 'mailpit', port: undefined },
      { caseName: 'SMTP_PORT non-numeric', host: 'mailpit', port: 'invalid' },
      { caseName: 'SMTP_PORT below 1', host: 'mailpit', port: 0 },
      { caseName: 'SMTP_PORT above 65535', host: 'mailpit', port: 65536 },
      { caseName: 'SMTP_PORT non-integer', host: 'mailpit', port: 1025.5 },
    ])(
      'should throw 500 INTERNAL_SERVER_ERROR when SMTP config is invalid: $caseName (NFR-015)',
      async ({ host, port }) => {
        const configService = {
          get: jest.fn((key: string) => (key === 'SMTP_HOST' ? host : port)),
        } as unknown as ConfigService;
        const mailer = new EmailVerificationMailerService(configService);

        await expectAppError(
          () =>
            mailer.sendVerificationEmail({
              to: 'customer@plantshop.vn',
              fullName: 'Nguyen Van An',
              verifyUrl: 'http://localhost:3000/api/v1/auth/verify-email?token=abc',
            }),
          HttpStatus.INTERNAL_SERVER_ERROR,
          ERROR_CODES.INTERNAL_SERVER_ERROR,
        );
      },
    );

    it('should send verification email via nodemailer transport containing verifyUrl (FR-008)', async () => {
      interface SentMailPayload {
        from: string;
        to: string;
        subject: string;
        text: string;
        html: string;
      }

      const configService = {
        get: jest.fn((key: string) => (key === 'SMTP_HOST' ? '  mailpit  ' : '1025')),
      } as unknown as ConfigService;
      const sendMail = jest
        .fn<Promise<{ messageId: string }>, [SentMailPayload]>()
        .mockResolvedValue({ messageId: 'msg-1' });
      const createTransportSpy = jest
        .spyOn(nodemailer, 'createTransport')
        .mockReturnValue({ sendMail } as unknown as ReturnType<typeof nodemailer.createTransport>);

      const mailer = new EmailVerificationMailerService(configService);
      const verifyUrl = 'http://localhost:3000/api/v1/auth/verify-email?token=abc&ref="1"';

      await mailer.sendVerificationEmail({
        to: 'customer@plantshop.vn',
        fullName: `<script>alert('An')</script>`,
        verifyUrl,
      });

      expect(createTransportSpy).toHaveBeenCalledWith({
        host: 'mailpit',
        port: 1025,
        secure: false,
        connectionTimeout: 5_000,
        greetingTimeout: 5_000,
        socketTimeout: 10_000,
      });
      expect(sendMail).toHaveBeenCalledTimes(1);
      const mailArg = sendMail.mock.calls[0][0];
      expect(mailArg.from).toBe('PlantShop <no-reply@plantshop.local>');
      expect(mailArg.to).toBe('customer@plantshop.vn');
      expect(mailArg.subject).toContain('PlantShop');
      expect(mailArg.text).toContain(verifyUrl);
      expect(mailArg.html).toContain('&lt;script&gt;alert(&#39;An&#39;)&lt;/script&gt;');
      expect(mailArg.html).toContain(
        'http://localhost:3000/api/v1/auth/verify-email?token=abc&amp;ref=&quot;1&quot;',
      );
      expect(mailArg.html).not.toContain('<script>');
    });

    it('should wrap SMTP transport failure into 500 INTERNAL_SERVER_ERROR (NFR-001)', async () => {
      const configService = {
        get: jest.fn((key: string) => (key === 'SMTP_HOST' ? 'mailpit' : 1025)),
      } as unknown as ConfigService;
      const smtpError = new Error('ECONNREFUSED');
      const sendMail = jest
        .fn()
        .mockRejectedValueOnce(smtpError)
        .mockRejectedValueOnce('string-smtp-failure');
      jest
        .spyOn(nodemailer, 'createTransport')
        .mockReturnValue({ sendMail } as unknown as ReturnType<typeof nodemailer.createTransport>);
      const errorLogSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);

      const mailer = new EmailVerificationMailerService(configService);

      await expectAppError(
        () =>
          mailer.sendVerificationEmail({
            to: 'customer@plantshop.vn',
            fullName: 'Nguyen Van An',
            verifyUrl: 'http://localhost:3000/api/v1/auth/verify-email?token=abc',
          }),
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_SERVER_ERROR,
      );
      expect(errorLogSpy).toHaveBeenNthCalledWith(
        1,
        'Failed to send verification email',
        smtpError.stack,
      );

      await expectAppError(
        () =>
          mailer.sendVerificationEmail({
            to: 'customer@plantshop.vn',
            fullName: 'Nguyen Van An',
            verifyUrl: 'http://localhost:3000/api/v1/auth/verify-email?token=abc',
          }),
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_CODES.INTERNAL_SERVER_ERROR,
      );
      expect(errorLogSpy).toHaveBeenNthCalledWith(
        2,
        'Failed to send verification email',
        'string-smtp-failure',
      );
    });

    it('should reuse cached transporter for same host/port, close old one on config change, and close on module destroy', async () => {
      let host = 'mailpit';
      let port = 1025;
      const configService = {
        get: jest.fn((key: string) => (key === 'SMTP_HOST' ? host : port)),
      } as unknown as ConfigService;

      const sendMail1 = jest.fn().mockResolvedValue({ messageId: 'm1' });
      const close1 = jest.fn();
      const sendMail2 = jest.fn().mockResolvedValue({ messageId: 'm2' });
      const close2 = jest.fn();

      const createTransportSpy = jest
        .spyOn(nodemailer, 'createTransport')
        .mockReturnValueOnce({
          sendMail: sendMail1,
          close: close1,
        } as unknown as ReturnType<typeof nodemailer.createTransport>)
        .mockReturnValueOnce({
          sendMail: sendMail2,
          close: close2,
        } as unknown as ReturnType<typeof nodemailer.createTransport>);

      const mailer = new EmailVerificationMailerService(configService);
      const input = {
        to: 'customer@plantshop.vn',
        fullName: 'Nguyen Van An',
        verifyUrl: 'http://localhost:3000/api/v1/auth/verify-email?token=abc',
      };

      await mailer.sendVerificationEmail(input);
      await mailer.sendVerificationEmail(input);
      expect(createTransportSpy).toHaveBeenCalledTimes(1);
      expect(sendMail1).toHaveBeenCalledTimes(2);
      expect(close1).not.toHaveBeenCalled();

      host = 'smtp.example.com';
      port = 587;
      await mailer.sendVerificationEmail(input);
      expect(close1).toHaveBeenCalledTimes(1);
      expect(createTransportSpy).toHaveBeenCalledTimes(2);
      expect(sendMail2).toHaveBeenCalledTimes(1);

      mailer.onModuleDestroy();
      expect(close2).toHaveBeenCalledTimes(1);
    });
  });

  describe('AuthService.requestEmailVerification', () => {
    it('should throw 401 UNAUTHORIZED when current user is not found', async () => {
      const { service, usersService, userRepo, sendVerificationEmail } = setupEmailVerification();
      usersService.findById.mockResolvedValue(null);

      await expectAppError(
        () => service.requestEmailVerification('10000000-0000-4000-8000-000000000099'),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );
      expect(userRepo.update).not.toHaveBeenCalled();
      expect(sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('should return { sent: true } without sending email when user is already verified', async () => {
      const { service, usersService, userRepo, sendVerificationEmail } = setupEmailVerification();
      const verifiedUser = createMockUser({ isEmailVerified: true });
      usersService.findById.mockResolvedValue(verifiedUser);

      const result = await service.requestEmailVerification(verifiedUser.id);

      expect(result).toEqual({ sent: true });
      expect(userRepo.update).not.toHaveBeenCalled();
      expect(sendVerificationEmail).not.toHaveBeenCalled();
    });

    it('should store SHA-256 token hash + 24h expiry, send link built from PUBLIC_BASE_URL, and return { sent: true } (FR-008, BR-028)', async () => {
      const { service, usersService, userRepo, sendVerificationEmail } = setupEmailVerification({
        publicBaseUrl: 'https://plantshop.example.com///',
      });
      const unverifiedUser = createMockUser({ isEmailVerified: false });
      usersService.findById.mockResolvedValue(unverifiedUser);

      const beforeMs = Date.now();
      const result = await service.requestEmailVerification(unverifiedUser.id);
      const afterMs = Date.now();

      expect(result).toEqual({ sent: true });
      expect(sendVerificationEmail).toHaveBeenCalledTimes(1);
      const sentArg = sendVerificationEmail.mock.calls[0][0];
      expect(sentArg.to).toBe(unverifiedUser.email);
      expect(sentArg.fullName).toBe(unverifiedUser.fullName);
      expect(
        sentArg.verifyUrl.startsWith(
          'https://plantshop.example.com/api/v1/auth/verify-email?token=',
        ),
      ).toBe(true);

      const parsedUrl = new URL(sentArg.verifyUrl);
      const rawToken = parsedUrl.searchParams.get('token');
      expect(rawToken).toMatch(/^[a-f0-9]{64}$/);

      expect(userRepo.update).toHaveBeenCalledTimes(1);
      const [whereArg, updatePayload] = userRepo.update.mock.calls[0];
      expect(whereArg).toEqual({ id: unverifiedUser.id });
      expect(updatePayload.emailVerifyTokenHash).toBe(sha256Hex(rawToken as string));
      expect(updatePayload.emailVerifyExpiresAt).toBeInstanceOf(Date);

      const ttlMs = 24 * 60 * 60 * 1000;
      const expiresMs = (updatePayload.emailVerifyExpiresAt as Date).getTime();
      expect(expiresMs).toBeGreaterThanOrEqual(beforeMs + ttlMs);
      expect(expiresMs).toBeLessThanOrEqual(afterMs + ttlMs);
    });
  });

  describe('AuthService.verifyEmail', () => {
    it('should mark isEmailVerified = true and return { verified: true } for a valid unexpired token (FR-008, BR-028)', async () => {
      const rawToken = 'valid-email-verify-token-hex';
      const unverifiedUser = createMockUser({
        isEmailVerified: false,
        emailVerifyTokenHash: sha256Hex(rawToken),
        emailVerifyExpiresAt: new Date(Date.now() + 60 * 60 * 1000),
      });
      const { service, userRepo, userQb } = setupEmailVerification({
        userByToken: unverifiedUser,
      });

      const result = await service.verifyEmail({ token: `  ${rawToken}  ` });

      expect(userRepo.createQueryBuilder).toHaveBeenCalledWith('user');
      expect(userQb.where).toHaveBeenCalledWith('user.email_verify_token_hash = :tokenHash', {
        tokenHash: sha256Hex(rawToken),
      });
      expect(userRepo.update).toHaveBeenCalledWith(
        { id: unverifiedUser.id },
        {
          isEmailVerified: true,
          emailVerifyExpiresAt: null,
        },
      );
      expect(result).toEqual({ verified: true });
    });

    it('should return { verified: true } idempotently when called again for an already verified user (FR-008, BR-028)', async () => {
      const rawToken = 'already-verified-token-hex';
      const verifiedUser = createMockUser({
        isEmailVerified: true,
        emailVerifyTokenHash: sha256Hex(rawToken),
        emailVerifyExpiresAt: null,
      });
      const { service, userRepo } = setupEmailVerification({
        userByToken: verifiedUser,
      });

      const result = await service.verifyEmail({ token: rawToken });

      expect(result).toEqual({ verified: true });
      expect(userRepo.update).not.toHaveBeenCalled();
    });

    it('should throw 400 INVALID_VERIFY_TOKEN when token is blank or does not match any user (BR-028)', async () => {
      const { service, userRepo } = setupEmailVerification({ userByToken: null });

      await expectAppError(
        () => service.verifyEmail({ token: '   ' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );
      expect(userRepo.createQueryBuilder).not.toHaveBeenCalled();

      await expectAppError(
        () => service.verifyEmail({ token: 'unknown-token' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );
      expect(userRepo.createQueryBuilder).toHaveBeenCalledTimes(1);
      expect(userRepo.update).not.toHaveBeenCalled();
    });

    it('should throw 400 INVALID_VERIFY_TOKEN when token is expired (> 24h) or expiry is null for an unverified user (BR-028)', async () => {
      const expiredUser = createMockUser({
        isEmailVerified: false,
        emailVerifyExpiresAt: new Date(Date.now() - 1000),
      });
      const setupExpired = setupEmailVerification({ userByToken: expiredUser });

      await expectAppError(
        () => setupExpired.service.verifyEmail({ token: 'expired-token' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );
      expect(setupExpired.userRepo.update).not.toHaveBeenCalled();

      const nullExpiryUser = createMockUser({
        isEmailVerified: false,
        emailVerifyExpiresAt: null,
      });
      const setupNullExpiry = setupEmailVerification({ userByToken: nullExpiryUser });

      await expectAppError(
        () => setupNullExpiry.service.verifyEmail({ token: 'null-expiry-token' }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_VERIFY_TOKEN,
      );
      expect(setupNullExpiry.userRepo.update).not.toHaveBeenCalled();
    });
  });

  describe('AuthController email verification endpoints', () => {
    it('requestEmailVerification requires @Roles(UserRole.CUSTOMER), returns HTTP 200 with ThrottlerGuard, and delegates userId (FR-008, NFR-002)', async () => {
      const authService = {
        requestEmailVerification: jest.fn().mockResolvedValue({ sent: true }),
      };
      const controller = new AuthController(authService as unknown as AuthService);

      const handler = Object.getOwnPropertyDescriptor(
        AuthController.prototype,
        'requestEmailVerification',
      )?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual([UserRole.CUSTOMER]);
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBe(HttpStatus.OK);
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toEqual([ThrottlerGuard]);

      const userId = '10000000-0000-4000-8000-000000000002';
      const result = await controller.requestEmailVerification(userId);
      expect(authService.requestEmailVerification).toHaveBeenCalledWith(userId);
      expect(result).toEqual({ sent: true });
    });

    it('verifyEmail is @Public(), returns HTTP 200 without ThrottlerGuard, and delegates VerifyEmailQueryDto (FR-008, NFR-002)', async () => {
      const authService = {
        verifyEmail: jest.fn().mockResolvedValue({ verified: true }),
      };
      const controller = new AuthController(authService as unknown as AuthService);

      const handler = Object.getOwnPropertyDescriptor(AuthController.prototype, 'verifyEmail')
        ?.value as object;
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(Reflect.getMetadata(ROLES_KEY, handler)).toBeUndefined();
      expect(Reflect.getMetadata(HTTP_CODE_METADATA, handler)).toBeUndefined();
      expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toBeUndefined();

      const query: VerifyEmailQueryDto = { token: 'verify-token-123' };
      const result = await controller.verifyEmail(query);
      expect(authService.verifyEmail).toHaveBeenCalledWith(query);
      expect(result).toEqual({ verified: true });
    });
  });
});
