import { HttpStatus, type ExecutionContext } from '@nestjs/common';
import { getMetadataArgsStorage, QueryFailedError, type Repository } from 'typeorm';
import { ERROR_CODES } from '../../common/constants/error-codes';
import {
  extractCurrentUser,
  type JwtUserPayload,
} from '../../common/decorators/current-user.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { UserProfileResponseDto } from './dto/user-profile-response.dto';
import { User } from './entities/user.entity';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

function createMockExecutionContext(user?: JwtUserPayload): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('T-105 UsersModule Scaffold', () => {
  it('marks passwordHash and emailVerifyTokenHash with select: false on User entity (NFR-004)', () => {
    const userColumns = getMetadataArgsStorage().columns.filter((column) => column.target === User);
    const columnMap = new Map(userColumns.map((column) => [column.propertyName, column]));

    expect(columnMap.get('passwordHash')?.options.select).toBe(false);
    expect(columnMap.get('emailVerifyTokenHash')?.options.select).toBe(false);
    expect(columnMap.has('email')).toBe(true);
    expect(columnMap.has('fullName')).toBe(true);
    expect(columnMap.has('role')).toBe(true);
    expect(columnMap.has('greenPoints')).toBe(true);
    expect(columnMap.has('isEmailVerified')).toBe(true);
  });

  it('extractCurrentUser returns full payload, specific field, or undefined', () => {
    const payload: JwtUserPayload = {
      sub: '10000000-0000-4000-8000-000000000002',
      email: 'dev.customer1@plantshop.local',
      role: UserRole.CUSTOMER,
    };

    expect(extractCurrentUser(undefined, createMockExecutionContext(payload))).toEqual(payload);
    expect(extractCurrentUser('sub', createMockExecutionContext(payload))).toBe(payload.sub);
    expect(extractCurrentUser('role', createMockExecutionContext(payload))).toBe(UserRole.CUSTOMER);
    expect(extractCurrentUser(undefined, createMockExecutionContext(undefined))).toBeUndefined();
  });

  it('instantiates UserProfileResponseDto with public profile fields only', () => {
    const dto = new UserProfileResponseDto();
    dto.id = '10000000-0000-4000-8000-000000000002';
    dto.email = 'dev.customer1@plantshop.local';
    dto.fullName = 'Nguyen Van An';
    dto.role = UserRole.CUSTOMER;
    dto.greenPoints = 120;
    dto.isEmailVerified = true;
    dto.createdAt = new Date('2026-12-08T00:00:00.000Z');

    expect(dto.email).toBe('dev.customer1@plantshop.local');
    expect(dto.greenPoints).toBe(120);
  });
});

function createMockUser(): User {
  const createdAt = new Date('2026-12-08T00:00:00.000Z');
  return {
    id: '10000000-0000-4000-8000-000000000002',
    email: 'dev.customer1@plantshop.local',
    passwordHash: '$2b$10$secret-hash',
    fullName: 'Nguyen Van An',
    role: UserRole.CUSTOMER,
    greenPoints: 120,
    isEmailVerified: true,
    emailVerifyTokenHash: 'secret-verify-token-hash',
    emailVerifyExpiresAt: new Date('2026-12-09T00:00:00.000Z'),
    googleId: 'google-sub-123',
    createdAt,
    updatedAt: createdAt,
  };
}

describe('UsersService', () => {
  it('is defined as an injectable service class', () => {
    expect(UsersService).toBeDefined();
  });

  it('getProfile returns 7 public profile fields without passwordHash or emailVerifyTokenHash', async () => {
    const mockUser = createMockUser();
    const findOne = jest.fn().mockResolvedValue(mockUser);
    const service = new UsersService({ findOne } as unknown as Repository<User>);

    const result = await service.getProfile(mockUser.id);

    expect(findOne).toHaveBeenCalledWith({ where: { id: mockUser.id } });
    expect(result).toEqual({
      id: mockUser.id,
      email: mockUser.email,
      fullName: mockUser.fullName,
      role: mockUser.role,
      greenPoints: mockUser.greenPoints,
      isEmailVerified: mockUser.isEmailVerified,
      createdAt: mockUser.createdAt,
    });
    expect(result).not.toHaveProperty('passwordHash');
    expect(result).not.toHaveProperty('emailVerifyTokenHash');
  });

  it('getProfile throws AppException (401 UNAUTHORIZED) when user does not exist', async () => {
    const findOne = jest.fn().mockResolvedValue(null);
    const service = new UsersService({ findOne } as unknown as Repository<User>);

    let caught: unknown;
    try {
      await service.getProfile('missing-id');
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AppException);
    const appError = caught as AppException;
    expect(appError.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(appError.errorCode).toBe(ERROR_CODES.UNAUTHORIZED);
  });

  it('findById queries repository by id', async () => {
    const mockUser = createMockUser();
    const findOne = jest.fn().mockResolvedValue(mockUser);
    const service = new UsersService({ findOne } as unknown as Repository<User>);

    const result = await service.findById(mockUser.id);

    expect(findOne).toHaveBeenCalledWith({ where: { id: mockUser.id } });
    expect(result).toBe(mockUser);
  });

  it('findByEmail normalizes email with trim() and toLowerCase() before querying', async () => {
    const mockUser = createMockUser();
    const findOne = jest.fn().mockResolvedValue(mockUser);
    const service = new UsersService({ findOne } as unknown as Repository<User>);

    const result = await service.findByEmail('  Dev.Customer1@PlantShop.Local  ');

    expect(findOne).toHaveBeenCalledWith({
      where: { email: 'dev.customer1@plantshop.local' },
    });
    expect(result).toBe(mockUser);
  });

  it('findByEmailWithPassword uses QueryBuilder addSelect("user.passwordHash")', async () => {
    const mockUser = createMockUser();
    const queryBuilder = {
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(mockUser),
    };
    const createQueryBuilder = jest.fn().mockReturnValue(queryBuilder);
    const service = new UsersService({ createQueryBuilder } as unknown as Repository<User>);

    const result = await service.findByEmailWithPassword('  Dev.Customer1@PlantShop.Local  ');

    expect(createQueryBuilder).toHaveBeenCalledWith('user');
    expect(queryBuilder.addSelect).toHaveBeenCalledWith('user.passwordHash');
    expect(queryBuilder.where).toHaveBeenCalledWith('user.email = :email', {
      email: 'dev.customer1@plantshop.local',
    });
    expect(queryBuilder.getOne).toHaveBeenCalled();
    expect(result).toBe(mockUser);
  });

  it('toProfileDto strips sensitive fields (passwordHash, emailVerifyTokenHash, googleId)', () => {
    const mockUser = createMockUser();
    const service = new UsersService({} as unknown as Repository<User>);

    const dto = service.toProfileDto(mockUser);

    expect(dto).toEqual({
      id: mockUser.id,
      email: mockUser.email,
      fullName: mockUser.fullName,
      role: mockUser.role,
      greenPoints: mockUser.greenPoints,
      isEmailVerified: mockUser.isEmailVerified,
      createdAt: mockUser.createdAt,
    });
    expect(dto).not.toHaveProperty('passwordHash');
    expect(dto).not.toHaveProperty('emailVerifyTokenHash');
    expect(dto).not.toHaveProperty('emailVerifyExpiresAt');
    expect(dto).not.toHaveProperty('googleId');
    expect(dto).not.toHaveProperty('updatedAt');
  });

  it('createCustomer creates CUSTOMER with greenPoints=0 and isEmailVerified=false', async () => {
    const mockUser = { ...createMockUser(), greenPoints: 0, isEmailVerified: false };
    const create = jest.fn().mockReturnValue(mockUser);
    const save = jest.fn().mockResolvedValue(mockUser);
    const service = new UsersService({ create, save } as unknown as Repository<User>);

    const result = await service.createCustomer({
      email: '  Dev.Customer1@PlantShop.Local  ',
      fullName: '  Nguyen Van An  ',
      passwordHash: '$2b$10$hash',
    });

    expect(create).toHaveBeenCalledWith({
      email: 'dev.customer1@plantshop.local',
      fullName: 'Nguyen Van An',
      passwordHash: '$2b$10$hash',
      role: UserRole.CUSTOMER,
      greenPoints: 0,
      isEmailVerified: false,
    });
    expect(save).toHaveBeenCalledWith(mockUser);
    expect(result).toBe(mockUser);
  });

  it('createCustomer maps PostgreSQL 23505 unique violation to 409 EMAIL_ALREADY_EXISTS and rethrows others', async () => {
    const create = jest.fn().mockReturnValue({});
    const duplicateError = new QueryFailedError('INSERT', [], {
      code: '23505',
    } as unknown as Error);
    const save = jest.fn().mockRejectedValueOnce(duplicateError);
    const service = new UsersService({ create, save } as unknown as Repository<User>);

    let caught: unknown;
    try {
      await service.createCustomer({
        email: 'dup@plantshop.vn',
        fullName: 'Test',
        passwordHash: 'hash',
      });
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AppException);
    const appError = caught as AppException;
    expect(appError.getStatus()).toBe(HttpStatus.CONFLICT);
    expect(appError.errorCode).toBe(ERROR_CODES.EMAIL_ALREADY_EXISTS);

    const otherError = new Error('db connection lost');
    save.mockRejectedValueOnce(otherError);
    await expect(
      service.createCustomer({ email: 'a@b.vn', fullName: 'Test', passwordHash: 'hash' }),
    ).rejects.toThrow('db connection lost');
  });
});

describe('UsersController', () => {
  it('getMe throws AppException (401 UNAUTHORIZED) when currentUser is missing and delegates otherwise', async () => {
    const profile = { id: 'u1', email: 'a@b.vn' } as UserProfileResponseDto;
    const usersService = { getProfile: jest.fn().mockResolvedValue(profile) };
    const controller = new UsersController(usersService as unknown as UsersService);

    let caught: unknown;
    try {
      await controller.getMe(undefined);
    } catch (error: unknown) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppException);
    expect((caught as AppException).getStatus()).toBe(HttpStatus.UNAUTHORIZED);

    const result = await controller.getMe({
      sub: 'u1',
      email: 'a@b.vn',
      role: UserRole.CUSTOMER,
    });
    expect(usersService.getProfile).toHaveBeenCalledWith('u1');
    expect(result).toBe(profile);
  });
});
