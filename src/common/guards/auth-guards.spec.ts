import 'reflect-metadata';
import { type ExecutionContext, HttpStatus } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { type Reflector } from '@nestjs/core';
import { type JwtService } from '@nestjs/jwt';
import { plainToInstance } from 'class-transformer';
import { ERROR_CODES } from '../constants/error-codes';
import {
  type AuthenticatedRequest,
  type JwtUserPayload,
} from '../decorators/current-user.decorator';
import { IS_PUBLIC_KEY, Public } from '../decorators/public.decorator';
import { ROLES_KEY, Roles } from '../decorators/roles.decorator';
import { TransformEmail } from '../decorators/transform-email.decorator';
import { UserRole } from '../enums/database.enums';
import { AppException } from '../exceptions/app.exception';
import { sha256Hex } from '../utils/crypto.util';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RolesGuard } from './roles.guard';

class DummyController {
  @Public()
  publicRoute(): void {}

  @Roles(UserRole.ADMIN)
  adminRoute(): void {}
}

class EmailDto {
  @TransformEmail()
  email: unknown;
}

function createGuardContext(
  request: AuthenticatedRequest & { headers?: { authorization?: string } },
): ExecutionContext {
  return {
    getHandler: () => () => undefined,
    getClass: () => DummyController,
    switchToHttp: () => ({
      getRequest: () => request,
    }),
  } as unknown as ExecutionContext;
}

async function expectAppError(
  fn: () => unknown,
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

describe('Auth Decorators & Utils', () => {
  it('@Public() sets IS_PUBLIC_KEY metadata to true', () => {
    const descriptor = Object.getOwnPropertyDescriptor(DummyController.prototype, 'publicRoute');
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBe(true);
  });

  it('@Roles() sets ROLES_KEY metadata with allowed roles', () => {
    const descriptor = Object.getOwnPropertyDescriptor(DummyController.prototype, 'adminRoute');
    expect(Reflect.getMetadata(ROLES_KEY, descriptor?.value as object)).toEqual([UserRole.ADMIN]);
  });

  it('TransformEmail trims and lowercases strings while keeping non-strings unchanged', () => {
    expect(plainToInstance(EmailDto, { email: '  User@PlantShop.VN  ' }).email).toBe(
      'user@plantshop.vn',
    );
    expect(plainToInstance(EmailDto, { email: 12345 }).email).toBe(12345);
  });

  it('sha256Hex returns deterministic 64-character lowercase hex digest', () => {
    const digest = sha256Hex('hello');
    expect(digest).toBe('2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
    expect(digest).toHaveLength(64);
    expect(sha256Hex('hello')).toBe(digest);
    expect(sha256Hex('world')).not.toBe(digest);
  });
});

describe('JwtAuthGuard', () => {
  const createGuard = (isPublic: boolean, verifyImpl?: jest.Mock) => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(isPublic),
    } as unknown as Reflector;
    const verifyAsync = verifyImpl ?? jest.fn();
    const jwtService = { verifyAsync } as unknown as JwtService;
    const configService = {
      getOrThrow: jest.fn().mockReturnValue('test-access-secret'),
    } as unknown as ConfigService;
    return {
      guard: new JwtAuthGuard(reflector, jwtService, configService),
      verifyAsync,
    };
  };

  it('allows request when route or controller has @Public() metadata', async () => {
    const { guard, verifyAsync } = createGuard(true);
    const result = await guard.canActivate(createGuardContext({}));
    expect(result).toBe(true);
    expect(verifyAsync).not.toHaveBeenCalled();
  });

  it.each([undefined, '', 'Basic abc', 'Bearer', 'Bearer   ', 'Bearer a b'])(
    'throws AppException (401 UNAUTHORIZED) when Authorization header is %p',
    async (authorization) => {
      const { guard } = createGuard(false);
      await expectAppError(
        () => guard.canActivate(createGuardContext({ headers: { authorization } })),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );
    },
  );

  it('throws AppException (401 UNAUTHORIZED) when JWT verification fails or token is expired', async () => {
    const verifyAsync = jest.fn().mockRejectedValue(new Error('jwt expired'));
    const { guard } = createGuard(false, verifyAsync);

    await expectAppError(
      () => guard.canActivate(createGuardContext({ headers: { authorization: 'Bearer bad.tok' } })),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
    );
  });

  it.each([
    { sub: 'user-1', jti: 'j1' },
    { sub: '', email: 'customer@plantshop.vn', role: UserRole.CUSTOMER },
    { sub: 'user-1', email: 123, role: UserRole.CUSTOMER },
    { sub: 'user-1', email: 'customer@plantshop.vn', role: 'SUPERADMIN' },
  ])(
    'throws AppException (401 UNAUTHORIZED) when decoded payload has invalid claims: %p',
    async (decodedPayload) => {
      const verifyAsync = jest.fn().mockResolvedValue(decodedPayload);
      const { guard } = createGuard(false, verifyAsync);
      const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {
        headers: { authorization: 'Bearer valid.jwt.token' },
      };

      await expectAppError(
        () => guard.canActivate(createGuardContext(request)),
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHORIZED,
      );
      expect(request.user).toBeUndefined();
    },
  );

  it('attaches { sub, email, role } to request.user without querying DB on valid token', async () => {
    const decoded = {
      sub: 'user-1',
      email: 'customer@plantshop.vn',
      role: UserRole.CUSTOMER,
      iat: 1700000000,
      exp: 1700000900,
    };
    const verifyAsync = jest.fn().mockResolvedValue(decoded);
    const { guard } = createGuard(false, verifyAsync);
    const request: AuthenticatedRequest & { headers?: { authorization?: string } } = {
      headers: { authorization: 'Bearer valid.jwt.token' },
    };

    const result = await guard.canActivate(createGuardContext(request));

    expect(result).toBe(true);
    expect(verifyAsync).toHaveBeenCalledWith('valid.jwt.token', { secret: 'test-access-secret' });
    expect(request.user).toEqual({
      sub: 'user-1',
      email: 'customer@plantshop.vn',
      role: UserRole.CUSTOMER,
    } satisfies JwtUserPayload);
  });
});

describe('RolesGuard', () => {
  const createGuard = (roles: UserRole[] | undefined) => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(roles),
    } as unknown as Reflector;
    return new RolesGuard(reflector);
  };

  it('allows request when no @Roles() metadata is present', () => {
    expect(createGuard(undefined).canActivate(createGuardContext({}))).toBe(true);
    expect(createGuard([]).canActivate(createGuardContext({}))).toBe(true);
  });

  it('throws AppException (401 UNAUTHORIZED) when request.user is missing', async () => {
    const guard = createGuard([UserRole.ADMIN]);
    await expectAppError(
      () => guard.canActivate(createGuardContext({})),
      HttpStatus.UNAUTHORIZED,
      ERROR_CODES.UNAUTHORIZED,
    );
  });

  it('throws AppException (403 FORBIDDEN) when user.role is not in required roles', async () => {
    const guard = createGuard([UserRole.ADMIN]);
    await expectAppError(
      () =>
        guard.canActivate(
          createGuardContext({
            user: { sub: 'u1', email: 'c@plantshop.vn', role: UserRole.CUSTOMER },
          }),
        ),
      HttpStatus.FORBIDDEN,
      ERROR_CODES.FORBIDDEN,
    );
  });

  it('allows request when user.role matches @Roles()', () => {
    const guard = createGuard([UserRole.CUSTOMER, UserRole.ADMIN]);
    const allowed = guard.canActivate(
      createGuardContext({
        user: { sub: 'u1', email: 'a@plantshop.vn', role: UserRole.ADMIN },
      }),
    );
    expect(allowed).toBe(true);
  });
});
