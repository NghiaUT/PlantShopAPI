import { HttpException, HttpStatus } from '@nestjs/common';
import type { ErrorCode } from '../constants/error-codes';

export interface AppExceptionOptions {
  statusCode: HttpStatus;
  errorCode: ErrorCode;
  message: string;
  details?: unknown;
}

/**
 * Exception nghiệp vụ chuẩn hóa cho toàn hệ thống (T-103).
 */
export class AppException extends HttpException {
  public readonly errorCode: ErrorCode;
  public readonly details: unknown;

  constructor(options: AppExceptionOptions) {
    super(
      {
        statusCode: options.statusCode,
        errorCode: options.errorCode,
        message: options.message,
        details: options.details ?? null,
      },
      options.statusCode,
    );
    this.errorCode = options.errorCode;
    this.details = options.details ?? null;
  }
}
