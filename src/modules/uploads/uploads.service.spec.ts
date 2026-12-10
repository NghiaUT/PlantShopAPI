import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { type ConfigService } from '@nestjs/config';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ERROR_CODES } from '../../common/constants/error-codes';
import { IS_PUBLIC_KEY } from '../../common/decorators/public.decorator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../common/enums/database.enums';
import { AppException } from '../../common/exceptions/app.exception';
import { UploadProductImageResponseDto } from './dto/upload-product-image-response.dto';
import {
  MAX_PRODUCT_IMAGE_SIZE_BYTES,
  PRODUCT_IMAGE_KEY_REGEX,
  type UploadedImageFile,
} from './uploads.constants';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';
import { detectAllowedImageExtension } from './utils/image-magic-bytes.util';

async function expectAppError(
  fn: () => unknown,
  statusCode: HttpStatus,
  errorCode: string,
): Promise<AppException> {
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
  return appError;
}

function createMockConfigService(values: Record<string, string>): ConfigService {
  return {
    getOrThrow: jest.fn((key: string): string => {
      const value = values[key];
      if (value === undefined) {
        throw new Error(`Missing config key: ${key}`);
      }
      return value;
    }),
  } as unknown as ConfigService;
}

const VALID_JPEG_BUFFER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const VALID_PNG_BUFFER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const VALID_WEBP_BUFFER = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
]);

describe('UploadsModule (T-109)', () => {
  describe('detectAllowedImageExtension', () => {
    it.each([
      {
        name: 'nhận diện đúng JPEG qua magic bytes FF D8 FF (FR-011, NFR-007)',
        buffer: VALID_JPEG_BUFFER,
        expected: 'jpg',
      },
      {
        name: 'nhận diện đúng PNG qua magic bytes 89 50 4E 47 0D 0A 1A 0A',
        buffer: VALID_PNG_BUFFER,
        expected: 'png',
      },
      {
        name: 'nhận diện đúng WebP qua header RIFF....WEBP',
        buffer: VALID_WEBP_BUFFER,
        expected: 'webp',
      },
      {
        name: 'trả về null cho file SVG giả mạo (>= 12 bytes)',
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        expected: null,
      },
      {
        name: 'trả về null cho file text giả mạo phần mở rộng (>= 12 bytes)',
        buffer: Buffer.from('this is plain text disguised as png'),
        expected: null,
      },
      {
        name: 'trả về null cho file GIF (GIF89a... >= 12 bytes)',
        buffer: Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary'),
        expected: null,
      },
      {
        name: 'trả về null cho file PDF (%PDF-1.7... >= 12 bytes)',
        buffer: Buffer.from('%PDF-1.7\n1 0 obj\n', 'ascii'),
        expected: null,
      },
      {
        name: 'trả về null cho container RIFF nhưng không phải WEBP (vd WAV)',
        buffer: Buffer.concat([
          Buffer.from('RIFF', 'ascii'),
          Buffer.from([0x00, 0x00, 0x00, 0x00]),
          Buffer.from('WAVE', 'ascii'),
        ]),
        expected: null,
      },
      {
        name: 'trả về null khi buffer rỗng',
        buffer: Buffer.alloc(0),
        expected: null,
      },
      {
        name: 'trả về null khi buffer JPEG bị cắt ngắn (< 3 bytes)',
        buffer: Buffer.from([0xff, 0xd8]),
        expected: null,
      },
      {
        name: 'trả về null khi buffer PNG bị cắt ngắn',
        buffer: Buffer.from([0x89, 0x50, 0x4e]),
        expected: null,
      },
    ])('nên $name', ({ buffer, expected }) => {
      expect(detectAllowedImageExtension(buffer)).toBe(expected);
    });
  });

  describe('UploadsService.saveProductImage', () => {
    let tempUploadDir: string;
    let service: UploadsService;

    beforeEach(async () => {
      tempUploadDir = await mkdtemp(join(tmpdir(), 'plantshop-uploads-test-'));
      service = new UploadsService(
        createMockConfigService({
          UPLOAD_DIR: tempUploadDir,
          PUBLIC_BASE_URL: 'http://localhost:3000',
        }),
      );
    });

    afterEach(async () => {
      await rm(tempUploadDir, { recursive: true, force: true });
    });

    it.each([
      { label: 'JPEG', ext: 'jpg', buffer: VALID_JPEG_BUFFER, mimetype: 'image/jpeg' },
      { label: 'PNG', ext: 'png', buffer: VALID_PNG_BUFFER, mimetype: 'image/png' },
      { label: 'WebP', ext: 'webp', buffer: VALID_WEBP_BUFFER, mimetype: 'image/webp' },
    ])(
      'nên lưu file $label hợp lệ xuống ${UPLOAD_DIR}/products/<uuid>.$ext và trả { key, url } (FR-011)',
      async ({ ext, buffer, mimetype }) => {
        const file: UploadedImageFile = {
          buffer,
          originalname: `sample.${ext}`,
          mimetype,
          size: buffer.length,
        };

        const result = await service.saveProductImage(file);

        expect(result.key).toMatch(PRODUCT_IMAGE_KEY_REGEX);
        expect(result.key.endsWith(`.${ext}`)).toBe(true);
        expect(result.url).toBe(`http://localhost:3000/uploads/${result.key}`);

        const savedBytes = await readFile(join(tempUploadDir, result.key));
        expect(savedBytes.equals(buffer)).toBe(true);
      },
    );

    it('nên ném 400 VALIDATION_ERROR khi thiếu file hoặc buffer rỗng', async () => {
      await expectAppError(
        () => service.saveProductImage(undefined),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );

      await expectAppError(
        () =>
          service.saveProductImage({
            buffer: Buffer.alloc(0),
            originalname: 'empty.png',
            mimetype: 'image/png',
            size: 0,
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.VALIDATION_ERROR,
      );
    });

    it('nên ném 400 FILE_TOO_LARGE khi dung lượng vượt 5MB (NFR-007)', async () => {
      await expectAppError(
        () =>
          service.saveProductImage({
            buffer: VALID_PNG_BUFFER,
            originalname: 'huge.png',
            mimetype: 'image/png',
            size: MAX_PRODUCT_IMAGE_SIZE_BYTES + 1,
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.FILE_TOO_LARGE,
      );
    });

    it('nên ném 400 INVALID_FILE_TYPE khi magic bytes không phải JPEG/PNG/WebP (NFR-007)', async () => {
      const fakePngBuffer = Buffer.from('fake png file content with 20+ bytes');
      await expectAppError(
        () =>
          service.saveProductImage({
            buffer: fakePngBuffer,
            originalname: 'disguised.png',
            mimetype: 'image/png',
            size: fakePngBuffer.length,
          }),
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_FILE_TYPE,
      );
    });
  });

  describe('UploadsService key & URL helpers', () => {
    let tempUploadDir: string;
    let service: UploadsService;

    beforeEach(async () => {
      tempUploadDir = await mkdtemp(join(tmpdir(), 'plantshop-uploads-test-'));
      service = new UploadsService(
        createMockConfigService({
          UPLOAD_DIR: tempUploadDir,
          PUBLIC_BASE_URL: 'http://localhost:3000///',
        }),
      );
    });

    afterEach(async () => {
      await rm(tempUploadDir, { recursive: true, force: true });
    });

    it('buildPublicUrl nên ghép PUBLIC_BASE_URL và /uploads/<key> không bị dư dấu "/"', () => {
      const url = service.buildPublicUrl('/products/550e8400-e29b-41d4-a716-446655440000.jpg');
      expect(url).toBe(
        'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
      );
    });

    it.each([
      {
        label: 'key jpg hợp lệ',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.jpg',
        expected: true,
      },
      {
        label: 'key png hợp lệ',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.png',
        expected: true,
      },
      {
        label: 'key webp hợp lệ',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.webp',
        expected: true,
      },
      {
        label: 'path traversal ../../etc/passwd',
        key: 'products/../../etc/passwd',
        expected: false,
      },
      {
        label: 'path traversal ../products/<uuid>.jpg',
        key: '../products/550e8400-e29b-41d4-a716-446655440000.jpg',
        expected: false,
      },
      {
        label: 'sai thư mục con avatars/',
        key: 'avatars/550e8400-e29b-41d4-a716-446655440000.jpg',
        expected: false,
      },
      {
        label: 'đuôi mở rộng không hỗ trợ (.gif)',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.gif',
        expected: false,
      },
      {
        label: 'đuôi mở rộng không hỗ trợ (.svg)',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.svg',
        expected: false,
      },
      {
        label: 'đuôi .jpeg không khớp chuẩn .jpg',
        key: 'products/550e8400-e29b-41d4-a716-446655440000.jpeg',
        expected: false,
      },
      {
        label: 'UUID viết hoa',
        key: 'products/550E8400-E29B-41D4-A716-446655440000.jpg',
        expected: false,
      },
      { label: 'chuỗi rỗng', key: '', expected: false },
    ])('isValidProductImageKey: $label -> $expected', ({ key, expected }) => {
      expect(service.isValidProductImageKey(key)).toBe(expected);
    });

    it('productImageExists nên trả true khi file tồn tại và false khi key sai hoặc file không tồn tại', async () => {
      const saved = await service.saveProductImage({
        buffer: VALID_JPEG_BUFFER,
        originalname: 'plant.jpg',
        mimetype: 'image/jpeg',
        size: VALID_JPEG_BUFFER.length,
      });

      await expect(service.productImageExists(saved.key)).resolves.toBe(true);
      await expect(
        service.productImageExists('products/550e8400-e29b-41d4-a716-446655440000.jpg'),
      ).resolves.toBe(false);
      await expect(service.productImageExists('products/../../etc/passwd')).resolves.toBe(false);
    });
  });

  describe('UploadsController & DTO', () => {
    it('nên gắn @Roles(UserRole.ADMIN) và không gắn @Public()', () => {
      expect(Reflect.getMetadata(ROLES_KEY, UploadsController)).toEqual([UserRole.ADMIN]);
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, UploadsController)).toBeUndefined();

      const descriptor = Object.getOwnPropertyDescriptor(
        UploadsController.prototype,
        'uploadProductImage',
      );
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, descriptor?.value as object)).toBeUndefined();
    });

    it('uploadProductImage nên ủy quyền file sang UploadsService.saveProductImage', async () => {
      const expected: UploadProductImageResponseDto = {
        key: 'products/550e8400-e29b-41d4-a716-446655440000.jpg',
        url: 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
      };
      const uploadsService = { saveProductImage: jest.fn().mockResolvedValue(expected) };
      const controller = new UploadsController(uploadsService as unknown as UploadsService);
      const file: UploadedImageFile = {
        buffer: VALID_JPEG_BUFFER,
        originalname: 'plant.jpg',
        mimetype: 'image/jpeg',
        size: VALID_JPEG_BUFFER.length,
      };

      const result = await controller.uploadProductImage(file);

      expect(uploadsService.saveProductImage).toHaveBeenCalledWith(file);
      expect(result).toBe(expected);
    });

    it('UploadProductImageResponseDto nên khởi tạo đúng key và url', () => {
      const dto = new UploadProductImageResponseDto();
      dto.key = 'products/550e8400-e29b-41d4-a716-446655440000.png';
      dto.url = 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.png';
      expect(dto.key).toBe('products/550e8400-e29b-41d4-a716-446655440000.png');
      expect(dto.url).toBe(
        'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.png',
      );
    });
  });
});
