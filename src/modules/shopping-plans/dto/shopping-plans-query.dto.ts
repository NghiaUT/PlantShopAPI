import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { ShoppingPlanStatus } from '../../../common/enums/database.enums';

/**
 * Query DTO cho danh sách kế hoạch mua sắm (`GET /api/v1/shopping-plans`, `FR-031`, `api-specification.md` §2.12 #47).
 */
export class ShoppingPlansQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: ShoppingPlanStatus,
    description: 'Lọc theo trạng thái kế hoạch (DRAFT | CONVERTED | ARCHIVED)',
  })
  @IsOptional()
  @IsEnum(ShoppingPlanStatus)
  status?: ShoppingPlanStatus;
}

/**
 * Query DTO cho báo giá xem trước Handoff (`GET /api/v1/shopping-plans/:id/checkout-preview`,
 * `FR-031`, `api-specification.md` §2.12 #51).
 */
export class CheckoutPreviewQueryDto {
  @ApiPropertyOptional({
    type: Number,
    default: 0,
    minimum: 0,
    description: 'Số điểm Green Points dự kiến sử dụng để xem trước mức giảm giá',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  usedPoints: number = 0;
}
