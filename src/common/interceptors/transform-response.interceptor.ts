import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, Observable } from 'rxjs';
import { BYPASS_ENVELOPE_KEY, isVnpayIpnPath } from '../decorators/bypass-envelope.decorator';
import { Request, Response } from 'express';

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedResponseData<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface ApiSuccessResponse<T> {
  statusCode: number;
  message: string;
  data: T;
  meta?: PaginationMeta;
}

/**
 * Global Interceptor bọc response thành công theo Unified Response Envelope (`api-specification.md`).
 * Bypass nếu có `@BypassEnvelope()` hoặc là path VNPay IPN (`/api/v1/payments/vnpay-ipn`).
 */
@Injectable()
export class TransformResponseInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T | unknown[]> | T
> {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T | unknown[]> | T> {
    const byPass = this.reflector.getAllAndOverride<boolean>(BYPASS_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    if (byPass || isVnpayIpnPath(request.path)) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload) => {
        const statusCode = response.statusCode;

        if (this.isPaginatedResponse(payload)) {
          return {
            statusCode,
            message: 'Success',
            data: payload.data,
            meta: payload.meta,
          };
        }

        return {
          statusCode,
          message: 'Success',
          data: payload,
        };
      }),
    );
  }

  private isPaginatedResponse(payload: unknown): payload is PaginatedResponseData<unknown> {
    if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
      return false;
    }

    const value = payload as Record<string, unknown>;
    const meta = value.meta as Record<string, unknown> | undefined;

    return (
      Array.isArray(value.data) &&
      typeof meta === 'object' &&
      meta !== null &&
      typeof meta.page === 'number' &&
      typeof meta.limit === 'number' &&
      typeof meta.totalItems === 'number' &&
      typeof meta.totalPages === 'number'
    );
  }
}
