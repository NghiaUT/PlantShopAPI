import { ApiPropertyOptional } from '@nestjs/swagger';
import { DEFAULT_LIMIT, DEFAULT_PAGE, MAX_LIMIT } from '../constants/pagination.constants';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * DTO chuẩn cho query phân trang (`?page=1&limit=20`).
 *
 * 1. `page?: number = DEFAULT_PAGE`:
 *    - `@ApiPropertyOptional({ default: DEFAULT_PAGE, minimum: 1 })`
 *    - `@IsOptional()`
 *    - `@Type(() => Number)`
 *    - `@IsInt()`
 *    - `@Min(1)`
 * 2. `limit?: number = DEFAULT_LIMIT`:
 *    - `@ApiPropertyOptional({ default: DEFAULT_LIMIT, minimum: 1, maximum: MAX_LIMIT })`
 *    - `@IsOptional()`
 *    - `@Type(() => Number)`
 *    - `@IsInt()`
 *    - `@Min(1)`
 *    - `@Max(MAX_LIMIT)`
 */
export class PaginationQueryDto {
  @ApiPropertyOptional({ default: DEFAULT_PAGE, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = DEFAULT_PAGE;

  @ApiPropertyOptional({ default: DEFAULT_LIMIT, minimum: 1, maximum: MAX_LIMIT })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit?: number = DEFAULT_LIMIT;
}
