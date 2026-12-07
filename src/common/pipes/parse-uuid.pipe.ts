import { HttpStatus, ParseUUIDPipe } from '@nestjs/common';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';

/**
 * Custom `ParseUUIDPipe` chuẩn hóa lỗi sai UUID về `400 VALIDATION_ERROR` (`NFR-003`).
 */
export class AppParseUUIDPipe extends ParseUUIDPipe {
  constructor() {
    super({
      version: '4',
      exceptionFactory: () =>
        new AppException({
          statusCode: HttpStatus.BAD_REQUEST,
          errorCode: ERROR_CODES.VALIDATION_ERROR,
          message: 'Invalid UUID format',
          details: [{ field: 'id', message: 'Must be a valid UUID v4' }],
        }),
    });
  }
}
