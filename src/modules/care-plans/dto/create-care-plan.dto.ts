import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  CARE_PLAN_CARE_TIP_MAX_LENGTH,
  CARE_PLAN_CARE_TIPS_MAX_ITEMS,
  CARE_PLAN_LIGHT_NOTE_MAX_LENGTH,
  CARE_PLAN_NICKNAME_MAX_LENGTH,
  CARE_PLAN_WATERING_INTERVAL_MAX,
  CARE_PLAN_WATERING_INTERVAL_MIN,
} from '../care-plans.constants';

function trimIfString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/**
 * DTO tạo mới một Care Plan (`POST /api/v1/care-plans`, `FR-034`, `BR-035`, `api-specification.md` #52).
 *
 * Bắt buộc truyền đúng 1 trong 2 nguồn: `orderItemId` (thuộc đơn `DELIVERED` của user)
 * HOẶC `productId` (sản phẩm loại `PLANT`, kể cả `is_active = false`).
 */
export class CreateCarePlanDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'UUID của dòng sản phẩm trong đơn hàng đã giao (DELIVERED) của khách hàng. Không được truyền đồng thời với productId.',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsUUID()
  orderItemId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'UUID của sản phẩm loại PLANT trong catalog (kể cả đã ẩn). Không được truyền đồng thời với orderItemId.',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({
    maxLength: CARE_PLAN_NICKNAME_MAX_LENGTH,
    example: 'Monstera góc bàn làm việc',
    description: 'Biệt danh của cây (mặc định lấy tên sản phẩm)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @Transform(trimIfString)
  @IsString()
  @MinLength(1)
  @MaxLength(CARE_PLAN_NICKNAME_MAX_LENGTH)
  nickname?: string;

  @ApiPropertyOptional({
    maxLength: CARE_PLAN_LIGHT_NOTE_MAX_LENGTH,
    nullable: true,
    example: 'Cạnh cửa sổ hướng Đông, ánh sáng tán xạ',
    description: 'Ghi chú ánh sáng / vị trí đặt cây (mặc định từ lightRequirement của sản phẩm)',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @Transform(trimIfString)
  @IsString()
  @MaxLength(CARE_PLAN_LIGHT_NOTE_MAX_LENGTH)
  lightNote?: string | null;

  @ApiPropertyOptional({
    minimum: CARE_PLAN_WATERING_INTERVAL_MIN,
    maximum: CARE_PLAN_WATERING_INTERVAL_MAX,
    example: 3,
    description: 'Chu kỳ tưới nước theo ngày lịch GMT+7 (1-30 ngày; mặc định copy từ sản phẩm)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsInt()
  @Min(CARE_PLAN_WATERING_INTERVAL_MIN)
  @Max(CARE_PLAN_WATERING_INTERVAL_MAX)
  wateringIntervalDays?: number;

  @ApiPropertyOptional({
    type: [String],
    maxItems: CARE_PLAN_CARE_TIPS_MAX_ITEMS,
    example: ['Giữ đất ẩm vừa phải', 'Lau lá định kỳ mỗi tuần'],
    description: 'Danh sách ghi chú chăm sóc (mặc định copy snapshot từ sản phẩm)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CARE_PLAN_CARE_TIPS_MAX_ITEMS)
  @IsString({ each: true })
  @MaxLength(CARE_PLAN_CARE_TIP_MAX_LENGTH, { each: true })
  careTips?: string[];

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    example: '2026-12-28T09:00:00.000Z',
    description:
      'Mốc tưới nước gần nhất (ISO 8601). Bỏ trống mặc định NOW(); truyền null tường minh để đánh dấu chưa tưới (đến hạn ngay hôm nay).',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsISO8601({ strict: true })
  lastWateredAt?: string | null;
}
