import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';

export interface ApiErrorResponse {
  statusCode: number;
  errorCode: string;
  message: string;
  details: unknown;
}

/**
 * Global Exception Filter chuẩn hóa mọi lỗi và ẩn stack trace (`NFR-001`, `api-specification.md`).
 */
@Catch()
@Injectable()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();

    // Xử lý ngoại lệ cho luồng vnpay-ipn.
    if (req.path === '/api/v1/payments/vnpay-ipn') {
      this.logger.error(
        'Lỗi thanh toán VNPay IPN',
        exception instanceof Error ? exception.stack : String(exception),
      );
      res.status(200).json({ RspCode: '99', Message: 'Unknown Error' });
      return;
    }

    let statusCode: number;
    let message: string;
    let errorCode: string;
    let details: unknown = null;

    // Phân loại exception:
    if (exception instanceof AppException) {
      statusCode = exception.getStatus();
      errorCode = exception.errorCode;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      switch (exception.getStatus()) {
        case 400:
          statusCode = 400;
          message = 'Validation Error';
          errorCode = ERROR_CODES.VALIDATION_ERROR;
          break;
        case 401:
          statusCode = 401;
          message = 'Unauthorized';
          errorCode = ERROR_CODES.UNAUTHORIZED;
          break;
        case 403:
          statusCode = 403;
          message = 'Forbidden';
          errorCode = ERROR_CODES.FORBIDDEN;
          break;
        case 404:
          statusCode = 404;
          message = 'Not Found';
          errorCode = ERROR_CODES.NOT_FOUND;
          break;
        case 429:
          statusCode = 429;
          message = 'Too Many Requests';
          errorCode = ERROR_CODES.TOO_MANY_REQUESTS;
          break;
        case 503:
          statusCode = 503;
          message = exception.message || 'Service Unavailable';
          errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
          break;
        default:
          statusCode = 500;
          message = 'Internal Server Error';
          errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
      }
    } else {
      if (exception instanceof Error) {
        this.logger.error(exception.message, exception.stack);
      } else {
        this.logger.error(String(exception));
      }
      statusCode = 500;
      message = 'Internal Server Error';
      errorCode = ERROR_CODES.INTERNAL_SERVER_ERROR;
    }
    res.status(statusCode).json({ statusCode, errorCode, message, details });
  }
}
