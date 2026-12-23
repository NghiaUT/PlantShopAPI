import { HttpStatus, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';

export interface ValidationErrorDetail {
  field: string;
  message: string;
}

/**
 * Chuyển đệ quy `ValidationError[]` từ `class-validator` thành danh sách `{ field, message }`.
 */
export function formatDtoValidationErrors(
  errors: ValidationError[],
  prefix = '',
): ValidationErrorDetail[] {
  const errorDetails: ValidationErrorDetail[] = [];

  for (const error of errors) {
    const field = prefix ? `${prefix}.${error.property}` : error.property;

    if (error.constraints) {
      for (const message of Object.values(error.constraints)) {
        errorDetails.push({
          field,
          message,
        });
      }
    }

    if (error.children?.length) {
      errorDetails.push(...formatDtoValidationErrors(error.children, field));
    }
  }
  return errorDetails;
}

/**
 * Tạo Global `ValidationPipe` theo `NFR-003`.
 */
export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (errors) =>
      new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Dữ liệu đầu vào không hợp lệ',
        details: formatDtoValidationErrors(errors),
      }),
  });
}
