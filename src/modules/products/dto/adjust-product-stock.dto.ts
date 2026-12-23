import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min, NotEquals } from 'class-validator';
import { LARGEST_DELTA_THRESHOLD } from '../products.constants';

/**
 * DTO điều chỉnh tồn kho theo delta (`PATCH /api/v1/admin/products/:id/stock`, `T-110`, `FR-015`, `NFR-009`).
 */
export class AdjustProductStockDto {
  @ApiProperty({
    example: 10,
    description: 'Số lượng điều chỉnh tồn kho (số nguyên âm hoặc dương, khác 0)',
  })
  @IsInt()
  @NotEquals(0, { message: 'Giá trị điều chỉnh tồn kho phải khác 0' })
  @Min(-LARGEST_DELTA_THRESHOLD)
  @Max(LARGEST_DELTA_THRESHOLD)
  delta: number;
}
