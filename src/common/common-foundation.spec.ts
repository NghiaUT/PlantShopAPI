import 'reflect-metadata';
import {
  BadRequestException,
  HttpStatus,
  Logger,
  MethodNotAllowedException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  type ArgumentsHost,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IsArray, IsBoolean, IsOptional, IsString, ValidateNested } from 'class-validator';
import { plainToInstance, Type } from 'class-transformer';
import { lastValueFrom, of } from 'rxjs';
import { ERROR_CODES } from './constants/error-codes';
import {
  BYPASS_ENVELOPE_KEY,
  BypassEnvelope,
  isVnpayIpnPath,
} from './decorators/bypass-envelope.decorator';
import { TransformBoolean } from './decorators/transform-boolean.decorator';
import { TransformString } from './decorators/transform-string.decorator';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { AppException } from './exceptions/app.exception';
import { AllExceptionsFilter } from './filters/all-exceptions.filter';
import { TransformResponseInterceptor } from './interceptors/transform-response.interceptor';
import { AppParseUUIDPipe } from './pipes/parse-uuid.pipe';
import { createGlobalValidationPipe, formatDtoValidationErrors } from './pipes/validation.pipe';
import { bigintTransformer } from './transformers/bigint.transformer';

class BooleanFilterDto {
  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  isPetFriendly?: boolean;
}

class ChildDto {
  @IsString()
  name!: string;
}

class TrimmedStringDto {
  @TransformString()
  @IsOptional()
  @IsString()
  label?: unknown;

  @TransformString()
  @IsOptional()
  @IsArray()
  tags?: unknown;
}

class ParentDto {
  @ValidateNested()
  @Type(() => ChildDto)
  child!: ChildDto;
}

function createHttpMock(path: string, initialStatus = 200) {
  const statusFn = jest.fn();
  const jsonFn = jest.fn();
  const response = {
    statusCode: initialStatus,
    status: (code: number) => {
      statusFn(code);
      return { json: jsonFn };
    },
  };
  const request = { path };
  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { request, response, host, statusFn, jsonFn };
}

describe('Common Foundation', () => {
  describe('bigintTransformer', () => {
    const toBigint = (value: number | null | undefined): string | null =>
      bigintTransformer.to(value) as string | null;
    const fromBigint = (value: string | null | undefined): number | null =>
      bigintTransformer.from(value) as number | null;

    it.each([
      [null, null],
      [undefined, null],
      [0, '0'],
      [520000, '520000'],
    ])('to(%p) returns %p', (input, expected) => {
      expect(toBigint(input)).toBe(expected);
    });

    it.each([
      [null, null],
      [undefined, null],
      ['0', 0],
      ['99000000000', 99000000000],
    ])('from(%p) returns %p', (input, expected) => {
      expect(fromBigint(input)).toBe(expected);
    });

    it('throws on unsafe integer, float, empty string, or NaN', () => {
      expect(() => toBigint(12.5)).toThrow();
      expect(() => toBigint(Number.MAX_SAFE_INTEGER + 1)).toThrow();
      expect(() => fromBigint('')).toThrow();
      expect(() => fromBigint('   ')).toThrow();
      expect(() => fromBigint('9007199254740993')).toThrow();
      expect(() => fromBigint('not-a-number')).toThrow();
    });
  });

  describe('TransformBoolean, PaginationQueryDto & ValidationPipe', () => {
    const pipe = createGlobalValidationPipe();

    it.each([
      ['true', true],
      ['false', false],
    ])('parses query boolean string %s -> %s', async (raw, expected) => {
      const result = (await pipe.transform(
        { isPetFriendly: raw },
        { type: 'query', metatype: BooleanFilterDto },
      )) as BooleanFilterDto;
      expect(result.isPetFriendly).toBe(expected);
    });

    it('rejects non-boolean string and forbids unknown fields', async () => {
      await expect(
        pipe.transform(
          { isPetFriendly: 'abc', extra: '1' },
          { type: 'query', metatype: BooleanFilterDto },
        ),
      ).rejects.toBeInstanceOf(AppException);
    });

    it('uses non-optional defaults and enforces page upper bound on PaginationQueryDto', async () => {
      const result = (await pipe.transform(
        {},
        { type: 'query', metatype: PaginationQueryDto },
      )) as PaginationQueryDto;
      expect(result.page).toBe(1);
      expect(result.limit).toBe(20);

      const maxPage = (await pipe.transform(
        { page: '100000' },
        { type: 'query', metatype: PaginationQueryDto },
      )) as PaginationQueryDto;
      expect(maxPage.page).toBe(100_000);

      await expect(
        pipe.transform({ page: '100001' }, { type: 'query', metatype: PaginationQueryDto }),
      ).rejects.toBeInstanceOf(AppException);

      await expect(
        pipe.transform(
          { page: '1000000000000000000' },
          { type: 'query', metatype: PaginationQueryDto },
        ),
      ).rejects.toBeInstanceOf(AppException);
    });

    it('formats nested DTO validation errors', async () => {
      const details = formatDtoValidationErrors([
        {
          property: 'items',
          children: [{ property: '0', constraints: { min: 'quantity must be >= 1' } }],
        },
      ]);
      expect(details).toEqual([{ field: 'items.0', message: 'quantity must be >= 1' }]);

      await expect(
        pipe.transform({ child: { name: 123 } }, { type: 'body', metatype: ParentDto }),
      ).rejects.toBeInstanceOf(AppException);
    });

    it('trims strings and string arrays while preserving non-strings with TransformString', () => {
      expect(plainToInstance(TrimmedStringDto, { label: '  Monstera  ' }).label).toBe('Monstera');
      expect(plainToInstance(TrimmedStringDto, { label: null }).label).toBeNull();
      expect(plainToInstance(TrimmedStringDto, { label: 123 }).label).toBe(123);
      expect(plainToInstance(TrimmedStringDto, {}).label).toBeUndefined();
      expect(
        plainToInstance(TrimmedStringDto, { tags: ['  Monstera  ', '  Pothos'] }).tags,
      ).toEqual(['Monstera', 'Pothos']);
      expect(plainToInstance(TrimmedStringDto, { tags: ['  a ', 123, null] }).tags).toEqual([
        'a',
        123,
        null,
      ]);
    });
  });

  describe('AppParseUUIDPipe', () => {
    const uuidPipe = new AppParseUUIDPipe();

    it('accepts both v4 UUID and deterministic Nil seed UUID', async () => {
      const v4 = '550e8400-e29b-41d4-a716-446655440000';
      const nilUuid = '00000000-0000-0000-0000-000000000000';
      await expect(uuidPipe.transform(v4, { type: 'param', data: 'id' })).resolves.toBe(v4);
      await expect(uuidPipe.transform(nilUuid, { type: 'param', data: 'id' })).resolves.toBe(
        nilUuid,
      );
    });

    it('reports exact param name in details when UUID is invalid', async () => {
      await expect(
        uuidPipe.transform('not-a-uuid', { type: 'param', data: 'productId' }),
      ).rejects.toMatchObject({
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        details: [{ field: 'productId', message: 'Giá trị phải là một UUID hợp lệ' }],
      });
    });
  });

  describe('TransformResponseInterceptor & isVnpayIpnPath', () => {
    it('detects VNPay IPN path with or without trailing slash', () => {
      expect(isVnpayIpnPath('/api/v1/payments/vnpay-ipn')).toBe(true);
      expect(isVnpayIpnPath('/api/v1/payments/vnpay-ipn/')).toBe(true);
      expect(isVnpayIpnPath('/api/v1/orders')).toBe(false);
    });

    it('wraps single and paginated responses and respects bypass', async () => {
      const reflector = new Reflector();
      const interceptor = new TransformResponseInterceptor(reflector);

      class DummyController {
        @BypassEnvelope()
        ipn() {}
        normal() {}
      }
      const ipnHandler = Object.getOwnPropertyDescriptor(DummyController.prototype, 'ipn')
        ?.value as () => void;
      const normalHandler = Object.getOwnPropertyDescriptor(DummyController.prototype, 'normal')
        ?.value as () => void;
      expect(Reflect.getMetadata(BYPASS_ENVELOPE_KEY, ipnHandler)).toBe(true);

      const makeCtx = (path: string, handler: () => void, statusCode = 201) =>
        ({
          getHandler: () => handler,
          getClass: () => DummyController,
          switchToHttp: () => ({
            getRequest: () => ({ path }),
            getResponse: () => ({ statusCode }),
          }),
        }) as unknown as ExecutionContext;

      const singleCall: CallHandler = { handle: () => of({ id: '1' }) };
      const single = await lastValueFrom(
        interceptor.intercept(makeCtx('/api/v1/orders', normalHandler, 201), singleCall),
      );
      expect(single).toEqual({ statusCode: 201, message: 'Success', data: { id: '1' } });

      const paginatedCall: CallHandler = {
        handle: () =>
          of({ data: [{ id: '1' }], meta: { page: 1, limit: 20, totalItems: 1, totalPages: 1 } }),
      };
      const paginated = await lastValueFrom(
        interceptor.intercept(makeCtx('/api/v1/products', normalHandler, 200), paginatedCall),
      );
      expect(paginated).toEqual({
        statusCode: 200,
        message: 'Success',
        data: [{ id: '1' }],
        meta: { page: 1, limit: 20, totalItems: 1, totalPages: 1 },
      });

      const ipnCall: CallHandler = {
        handle: () => of({ RspCode: '00', Message: 'Confirm Success' }),
      };
      const bypassedByPath = await lastValueFrom(
        interceptor.intercept(makeCtx('/api/v1/payments/vnpay-ipn/', normalHandler, 200), ipnCall),
      );
      expect(bypassedByPath).toEqual({ RspCode: '00', Message: 'Confirm Success' });

      const decoratorCall: CallHandler = { handle: () => of({ ok: true }) };
      const bypassedByDecorator = await lastValueFrom(
        interceptor.intercept(makeCtx('/api/v1/custom', ipnHandler, 200), decoratorCall),
      );
      expect(bypassedByDecorator).toEqual({ ok: true });
    });
  });

  describe('AllExceptionsFilter', () => {
    const filter = new AllExceptionsFilter();
    let errorSpy: jest.SpyInstance;

    beforeEach(() => {
      errorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    });

    afterEach(() => {
      errorSpy.mockRestore();
    });

    it('returns raw 200 JSON on VNPay IPN path even with trailing slash', () => {
      const { host, statusFn, jsonFn } = createHttpMock('/api/v1/payments/vnpay-ipn/');
      filter.catch(new Error('db down'), host);
      expect(statusFn).toHaveBeenCalledWith(200);
      expect(jsonFn).toHaveBeenCalledWith({ RspCode: '99', Message: 'Unknown Error' });
    });

    it('formats AppException, maps 413 -> 400 FILE_TOO_LARGE, and preserves 4xx/JSON parse errors', () => {
      const appMock = createHttpMock('/api/v1/orders');
      filter.catch(
        new AppException({
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
          message: 'Out of stock',
          details: { productId: 'p1' },
        }),
        appMock.host,
      );
      expect(appMock.statusFn).toHaveBeenCalledWith(409);
      expect(appMock.jsonFn).toHaveBeenCalledWith({
        statusCode: 409,
        errorCode: ERROR_CODES.INSUFFICIENT_STOCK,
        message: 'Out of stock',
        details: { productId: 'p1' },
      });

      const tooLargeMock = createHttpMock('/api/v1/uploads/products');
      filter.catch(new PayloadTooLargeException(), tooLargeMock.host);
      expect(tooLargeMock.statusFn).toHaveBeenCalledWith(400);
      expect(tooLargeMock.jsonFn).toHaveBeenCalledWith(
        expect.objectContaining({ errorCode: ERROR_CODES.FILE_TOO_LARGE }),
      );

      const badJsonMock = createHttpMock('/api/v1/orders');
      filter.catch(new BadRequestException('Unexpected token } in JSON'), badJsonMock.host);
      expect(badJsonMock.statusFn).toHaveBeenCalledWith(400);
      expect(badJsonMock.jsonFn).toHaveBeenCalledWith(
        expect.objectContaining({
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Unexpected token } in JSON',
        }),
      );

      const methodMock = createHttpMock('/api/v1/health');
      filter.catch(new MethodNotAllowedException(), methodMock.host);
      expect(methodMock.statusFn).toHaveBeenCalledWith(405);
    });

    it('logs and hides stack traces on 503 and unexpected errors', () => {
      const svcMock = createHttpMock('/health');
      filter.catch(new ServiceUnavailableException('Database unavailable'), svcMock.host);
      expect(svcMock.statusFn).toHaveBeenCalledWith(503);
      expect(svcMock.jsonFn).toHaveBeenCalledWith({
        statusCode: 503,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Database unavailable',
        details: null,
      });

      const crashMock = createHttpMock('/api/v1/orders');
      filter.catch(new Error('secret pg error'), crashMock.host);
      expect(crashMock.statusFn).toHaveBeenCalledWith(500);
      expect(crashMock.jsonFn).toHaveBeenCalledWith({
        statusCode: 500,
        errorCode: ERROR_CODES.INTERNAL_SERVER_ERROR,
        message: 'Lỗi hệ thống nội bộ',
        details: null,
      });
      expect(errorSpy).toHaveBeenCalledTimes(2);
    });

    it('correlates requestId in error logs and records errorCode in res.locals when present', () => {
      const locals: { requestId?: string; errorCode?: string } = { requestId: 'req-corr-001' };
      const statusFn = jest.fn();
      const jsonFn = jest.fn();
      const response = {
        statusCode: 200,
        locals,
        status: (code: number) => {
          statusFn(code);
          return { json: jsonFn };
        },
      };
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({ path: '/api/v1/orders' }),
          getResponse: () => response,
        }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('unexpected db failure'), host);
      expect(locals.errorCode).toBe(ERROR_CODES.INTERNAL_SERVER_ERROR);
      expect(errorSpy).toHaveBeenCalledWith(
        '[req-corr-001] unexpected db failure',
        expect.any(String),
      );

      const ipnLocals: { requestId?: string; errorCode?: string } = { requestId: 'req-ipn-001' };
      const ipnHost = {
        switchToHttp: () => ({
          getRequest: () => ({ path: '/api/v1/payments/vnpay-ipn' }),
          getResponse: () => ({
            statusCode: 200,
            locals: ipnLocals,
            status: (code: number) => {
              statusFn(code);
              return { json: jsonFn };
            },
          }),
        }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('ipn boom'), ipnHost);
      expect(ipnLocals.errorCode).toBe(ERROR_CODES.INTERNAL_SERVER_ERROR);
      expect(errorSpy).toHaveBeenCalledWith(
        '[req-ipn-001] Lỗi thanh toán VNPay IPN',
        expect.any(String),
      );
    });
  });
});
