/**
 * Hằng số và kiểu dùng chung cho `UploadsModule` (`T-109`, `FR-011`, `NFR-007`, `ADR-011`).
 */
export const MAX_PRODUCT_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export const PRODUCTS_UPLOAD_SUBDIR = 'products';

export const PRODUCT_IMAGE_KEY_REGEX =
  /^products\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/;

export type AllowedImageExtension = 'jpg' | 'png' | 'webp';

export interface UploadedImageFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}
