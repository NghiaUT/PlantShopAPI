import { Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { UploadProductImageResponseDto } from './dto/upload-product-image-response.dto';
import { MAX_PRODUCT_IMAGE_SIZE_BYTES, type UploadedImageFile } from './uploads.constants';
import { UploadsService } from './uploads.service';

/**
 * Controller upload hình ảnh sản phẩm (`POST /api/v1/uploads/products`, `T-109`, `FR-011`, `NFR-007`).
 *
 * Lưu ý:
 * - Chỉ `ADMIN` được phép upload (`@Roles(UserRole.ADMIN)`).
 * - Static files `/uploads/*` và `helmet` `crossOriginResourcePolicy: 'cross-origin'` đã được cấu hình trong `src/main.ts`.
 * - Multer `413 Payload Too Large` đã được `AllExceptionsFilter` ánh xạ về `400 FILE_TOO_LARGE`.
 */
@ApiTags('Uploads')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('products')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_PRODUCT_IMAGE_SIZE_BYTES },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Ảnh sản phẩm (JPEG/PNG/WebP, tối đa 5MB)',
        },
      },
    },
  })
  @ApiOperation({ summary: 'Upload 1 ảnh sản phẩm (JPEG/PNG/WebP, tối đa 5MB)' })
  @ApiCreatedResponse({ type: UploadProductImageResponseDto })
  @ApiBadRequestResponse({
    description:
      'Thiếu file, vượt quá 5MB (FILE_TOO_LARGE) hoặc sai magic bytes (INVALID_FILE_TYPE)',
  })
  @ApiUnauthorizedResponse({ description: 'Thiếu hoặc sai access token (UNAUTHORIZED)' })
  @ApiForbiddenResponse({ description: 'Chỉ ADMIN mới được phép truy cập (FORBIDDEN)' })
  uploadProductImage(
    @UploadedFile() file: UploadedImageFile | undefined,
  ): Promise<UploadProductImageResponseDto> {
    return this.uploadsService.saveProductImage(file);
  }
}
