import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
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
 * DTO cập nhật Care Plan (`PATCH /api/v1/care-plans/:id`, `FR-034`, `api-specification.md` #56).
 */
export class UpdateCarePlanDto {
  @ApiPropertyOptional({
    maxLength: CARE_PLAN_NICKNAME_MAX_LENGTH,
    example: 'Monstera phòng khách',
    description: 'Biệt danh mới của cây',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @Transform(trimIfString)
  @IsString()
  @MinLength(1)
  @MaxLength(CARE_PLAN_NICKNAME_MAX_LENGTH)
  nickname?: string;

  @ApiPropertyOptional({
    minimum: CARE_PLAN_WATERING_INTERVAL_MIN,
    maximum: CARE_PLAN_WATERING_INTERVAL_MAX,
    example: 5,
    description: 'Chu kỳ tưới nước mới (1-30 ngày; hệ thống tính lại hạn tưới tức thì)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsInt()
  @Min(CARE_PLAN_WATERING_INTERVAL_MIN)
  @Max(CARE_PLAN_WATERING_INTERVAL_MAX)
  wateringIntervalDays?: number;

  @ApiPropertyOptional({
    maxLength: CARE_PLAN_LIGHT_NOTE_MAX_LENGTH,
    nullable: true,
    example: 'Gần ban công có rèm che',
    description: 'Ghi chú vị trí / ánh sáng mới (truyền null để xóa)',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @Transform(trimIfString)
  @IsString()
  @MaxLength(CARE_PLAN_LIGHT_NOTE_MAX_LENGTH)
  lightNote?: string | null;

  @ApiPropertyOptional({
    type: [String],
    maxItems: CARE_PLAN_CARE_TIPS_MAX_ITEMS,
    example: ['Tưới khi mặt đất khô 2cm'],
    description: 'Danh sách hướng dẫn chăm sóc mới',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(CARE_PLAN_CARE_TIPS_MAX_ITEMS)
  @IsString({ each: true })
  @MaxLength(CARE_PLAN_CARE_TIP_MAX_LENGTH, { each: true })
  careTips?: string[];

  @ApiPropertyOptional({
    type: Boolean,
    example: false,
    description: 'Bật/tắt trạng thái theo dõi cây',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
