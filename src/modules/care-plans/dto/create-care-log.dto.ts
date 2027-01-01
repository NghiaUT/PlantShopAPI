import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsISO8601, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { CareActionType } from '../../../common/enums/database.enums';
import { CARE_LOG_NOTE_MAX_LENGTH } from '../care-plans.constants';

function trimIfString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/**
 * DTO ghi nhận nhật ký chăm sóc cây (`POST /api/v1/care-plans/:id/logs`,
 * `FR-034`, `BR-035`, `api-specification.md` #58).
 */
export class CreateCareLogDto {
  @ApiProperty({
    enum: CareActionType,
    example: CareActionType.WATER,
    description:
      'Loại hành động chăm sóc (chỉ WATER mới cập nhật last_watered_at của Care Plan trong cùng transaction)',
  })
  @IsEnum(CareActionType)
  actionType: CareActionType;

  @ApiPropertyOptional({
    maxLength: CARE_LOG_NOTE_MAX_LENGTH,
    nullable: true,
    example: 'Tưới 300ml nước sạch, đất thoát nước tốt',
    description: 'Ghi chú tùy chọn cho lần chăm sóc',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @Transform(trimIfString)
  @IsString()
  @MaxLength(CARE_LOG_NOTE_MAX_LENGTH)
  note?: string | null;

  @ApiPropertyOptional({
    format: 'date-time',
    example: '2026-12-29T01:30:00.000Z',
    description:
      'Thời điểm thực hiện (ISO 8601 timestamptz). Mặc định NOW(), không được vượt quá hiện tại +5 phút.',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  performedAt?: string;
}
