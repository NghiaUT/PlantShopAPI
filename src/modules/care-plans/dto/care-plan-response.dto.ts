import { ApiProperty } from '@nestjs/swagger';
import { CareActionType } from '../../../common/enums/database.enums';

/**
 * Response DTO cho một bản ghi nhật ký chăm sóc (`care_logs`).
 */
export class CareLogResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  carePlanId: string;

  @ApiProperty({ enum: CareActionType })
  actionType: CareActionType;

  @ApiProperty({ type: String, nullable: true })
  note: string | null;

  @ApiProperty({ type: Date })
  performedAt: Date;

  @ApiProperty({ type: Date })
  createdAt: Date;

  @ApiProperty({ type: Date })
  updatedAt: Date;
}

/**
 * Response DTO cho một Care Plan kèm lịch tưới tính động theo `GMT+7` (`CareScheduleService`).
 */
export class CarePlanResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  userId: string;

  @ApiProperty({ format: 'uuid' })
  productId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  orderItemId: string | null;

  @ApiProperty()
  nickname: string;

  @ApiProperty({ type: String, nullable: true })
  lightNote: string | null;

  @ApiProperty({ minimum: 1, maximum: 30 })
  wateringIntervalDays: number;

  @ApiProperty({ type: [String] })
  careTips: string[];

  @ApiProperty({ type: Date, nullable: true })
  lastWateredAt: Date | null;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({
    example: '2026-12-31',
    description: 'Ngày dự kiến tưới tiếp theo theo lịch Asia/Ho_Chi_Minh (YYYY-MM-DD)',
  })
  nextWateringDate: string;

  @ApiProperty({
    description: 'true nếu nextWateringDate <= ngày hôm nay theo GMT+7 (hoặc chưa từng tưới)',
  })
  isDue: boolean;

  @ApiProperty({
    minimum: 0,
    description: 'Số ngày quá hạn tưới tính theo ngày lịch GMT+7 (>= 0)',
  })
  overdueDays: number;

  @ApiProperty({ type: Date })
  createdAt: Date;

  @ApiProperty({ type: Date })
  updatedAt: Date;
}

/**
 * Response DTO cho từng item trong `GET /api/v1/care-plans/due` (kèm `todayGmt7`).
 */
export class DueCarePlanItemResponseDto extends CarePlanResponseDto {
  @ApiProperty({
    example: '2026-12-29',
    description: 'Ngày hôm nay tại server theo múi giờ Asia/Ho_Chi_Minh (YYYY-MM-DD)',
  })
  todayGmt7: string;
}

/**
 * Response DTO chi tiết cho `GET /api/v1/care-plans/:id` (kèm danh sách nhật ký gần nhất).
 */
export class CarePlanDetailResponseDto extends CarePlanResponseDto {
  @ApiProperty({ type: [CareLogResponseDto] })
  logs: CareLogResponseDto[];
}

/**
 * Response DTO cho `DELETE /api/v1/care-plans/:id`.
 */
export class DeleteCarePlanResponseDto {
  @ApiProperty({ example: true })
  deleted: boolean;
}

/**
 * Response DTO cho `POST /api/v1/care-plans/:id/logs`.
 */
export class CreateCareLogResponseDto {
  @ApiProperty({ type: CareLogResponseDto })
  log: CareLogResponseDto;

  @ApiProperty({ type: CarePlanResponseDto })
  carePlan: CarePlanResponseDto;
}
