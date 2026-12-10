import { ApiProperty } from '@nestjs/swagger';
import { IsInt, NotEquals } from 'class-validator';

/**
 * DTO điều chỉnh tồn kho theo delta (`PATCH /api/v1/admin/products/:id/stock`, `T-110`, `FR-015`, `NFR-009`).
 */
export class AdjustProductStockDto {
  @ApiProperty({
    example: 10,
    description: 'Số lượng điều chỉnh tồn kho (số nguyên âm hoặc dương, khác 0)',
  })
  @IsInt()
  @NotEquals(0, { message: 'delta must not be 0' })
  delta: number;
}
