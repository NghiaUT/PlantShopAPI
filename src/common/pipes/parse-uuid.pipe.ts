import { ArgumentMetadata, HttpStatus, Injectable, ParseUUIDPipe } from '@nestjs/common';
import { AppException } from '../exceptions/app.exception';
import { ERROR_CODES } from '../constants/error-codes';

/**
 * Custom `ParseUUIDPipe` chuẩn hóa lỗi sai UUID về `400 VALIDATION_ERROR` (`NFR-003`).
 */
@Injectable()
export class AppParseUUIDPipe extends ParseUUIDPipe {
  override async transform(
    value: string,
    metadata: ArgumentMetadata,
  ): Promise<string | null | undefined> {
    try {
      return await super.transform(value, metadata);
    } catch {
      const field = metadata.data || 'id';
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Định dạng UUID không hợp lệ',
        details: [{ field, message: 'Giá trị phải là một UUID hợp lệ' }],
      });
    }
  }
}
