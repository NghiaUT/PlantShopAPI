import { ApiProperty } from '@nestjs/swagger';

/**
 * DTO phản hồi danh mục công khai cho `GET /api/v1/categories`
 * (`FR-009`, `docs/architecture/api-specification.md` mục 2.3).
 */
export class CategoryResponseDto {
  @ApiProperty({
    format: 'uuid',
    example: '20000000-0000-4000-8000-000000000001',
  })
  id: string;

  @ApiProperty({
    example: 'Cây Nội Thất',
  })
  name: string;

  @ApiProperty({
    example: 'cay-noi-that',
  })
  slug: string;

  @ApiProperty({
    example: true,
  })
  isActive: boolean;
}

/**
 * DTO phản hồi danh mục cho các endpoint Admin CRUD (`GET/POST/PATCH /api/v1/admin/categories*`, `FR-010`).
 */
export class AdminCategoryResponseDto extends CategoryResponseDto {
  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-10T02:00:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-10T02:00:00.000Z',
  })
  updatedAt: Date;
}

/**
 * DTO phản hồi cho `DELETE /api/v1/admin/categories/:id` (`FR-010`).
 */
export class DeleteCategoryResponseDto {
  @ApiProperty({ example: true })
  deleted: boolean;
}
