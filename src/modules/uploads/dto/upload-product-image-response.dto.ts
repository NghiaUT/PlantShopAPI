import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO phản hồi cho `POST /api/v1/uploads/products` (`T-109`, `FR-011`, `ADR-011`).
 */
export class UploadProductImageResponseDto {
  @ApiProperty({
    example: 'products/550e8400-e29b-41d4-a716-446655440000.jpg',
    description: 'Key tương đối lưu trong DB (khớp ^products/<uuid>.(jpg|png|webp)$)',
  })
  key: string;

  @ApiProperty({
    example: 'http://localhost:3000/uploads/products/550e8400-e29b-41d4-a716-446655440000.jpg',
    description: 'URL công khai đầy đủ ghép từ PUBLIC_BASE_URL + /uploads/ + key',
  })
  url: string;
}
