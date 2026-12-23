import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UploadProductImageResponseDto } from './dto/upload-product-image-response.dto';
import {
  MAX_PRODUCT_IMAGE_SIZE_BYTES,
  PRODUCT_IMAGE_KEY_REGEX,
  PRODUCTS_UPLOAD_SUBDIR,
  type UploadedImageFile,
} from './uploads.constants';
import { join, resolve } from 'node:path';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { AppException } from '../../common/exceptions/app.exception';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { detectAllowedImageExtension } from './utils/image-magic-bytes.util';
import { randomUUID } from 'node:crypto';

/**
 * Service xử lý upload ảnh sản phẩm và xác thực key trên Docker Volume (`T-109`, `FR-011`, `NFR-007`, `ADR-011`).
 *
 * Lưu ý (`ADR-011`, Out-of-Scope V1):
 * - Chỉ lưu `key` tương đối (`products/<uuid>.<ext>`), build `url` động từ `PUBLIC_BASE_URL`.
 * - Export service này để `ProductsModule` (`T-110`) tái sử dụng `isValidProductImageKey`, `productImageExists`, `buildPublicUrl`.
 * - Không viết job dọn ảnh mồ côi trong V1.
 */
@Injectable()
export class UploadsService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Kiểm tra file upload (kích thước, magic bytes), lưu xuống `${UPLOAD_DIR}/products/<uuid>.<ext>`
   * và trả về `{ key, url }` (`FR-011`, `NFR-007`, `ADR-011`).
   */
  async saveProductImage(
    file: UploadedImageFile | undefined,
  ): Promise<UploadProductImageResponseDto> {
    if (!file?.buffer || file.buffer.length === 0)
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.VALIDATION_ERROR,
        message: 'Vui lòng chọn tệp hình ảnh để tải lên',
        details: [{ field: 'file', message: 'Vui lòng chọn tệp hình ảnh để tải lên' }],
      });

    if (
      file.size > MAX_PRODUCT_IMAGE_SIZE_BYTES ||
      file.buffer.length > MAX_PRODUCT_IMAGE_SIZE_BYTES
    )
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.FILE_TOO_LARGE,
        message: 'Kích thước tệp vượt quá giới hạn tối đa 5MB',
      });

    const ext = detectAllowedImageExtension(file.buffer);

    if (!ext)
      throw new AppException({
        statusCode: HttpStatus.BAD_REQUEST,
        errorCode: ERROR_CODES.INVALID_FILE_TYPE,
        message: 'Định dạng tệp không hợp lệ (chỉ chấp nhận JPEG, PNG, WebP)',
      });

    const fileName = `${randomUUID()}.${ext}`;
    const uploadDir = this.configService.getOrThrow<string>('UPLOAD_DIR');

    const targetDir = join(resolve(uploadDir), PRODUCTS_UPLOAD_SUBDIR);

    await mkdir(targetDir, { recursive: true });
    await writeFile(join(targetDir, fileName), file.buffer, { flag: 'wx' });

    const key = `${PRODUCTS_UPLOAD_SUBDIR}/${fileName}`;
    return { key, url: this.buildPublicUrl(key) };
  }

  /**
   * Ghép URL công khai động từ `PUBLIC_BASE_URL` và `key` tương đối (`NFR-007`, `ADR-011`).
   */
  buildPublicUrl(key: string): string {
    const baseUrl = this.configService.getOrThrow<string>('PUBLIC_BASE_URL').replace(/\/+$/, '');

    const normalizedKey = key.replace(/^\/+/, '');

    return `${baseUrl}/uploads/${normalizedKey}`;
  }

  /**
   * Kiểm tra `key` khớp regex `^products/<uuid>\.(jpg|png|webp)$` (chống path traversal, `NFR-007`, `ADR-011`).
   */
  isValidProductImageKey(key: string): boolean {
    return PRODUCT_IMAGE_KEY_REGEX.test(key);
  }

  /**
   * Kiểm tra `key` hợp lệ và file tồn tại thực tế trên volume `${UPLOAD_DIR}` (phục vụ `T-110`, `NFR-007`).
   */
  async productImageExists(key: string): Promise<boolean> {
    if (!this.isValidProductImageKey(key)) {
      return false;
    }
    const uploadDir = this.configService.getOrThrow<string>('UPLOAD_DIR');
    const fullPath = resolve(uploadDir, key);
    try {
      await access(fullPath);
      return true;
    } catch {
      return false;
    }
  }
}
