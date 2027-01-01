import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { LightRequirement } from '../../../common/enums/database.enums';
import {
  SHOPPING_PLAN_BUDGET_MIN,
  SHOPPING_PLAN_ITEM_QUANTITY_MAX,
  SHOPPING_PLAN_ITEM_QUANTITY_MIN,
  SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH,
  SHOPPING_PLAN_ITEM_WARNING_MAX_LENGTH,
  SHOPPING_PLAN_ITEM_WARNINGS_MAX,
  SHOPPING_PLAN_ITEMS_MAX,
  SHOPPING_PLAN_ITEMS_MIN,
  SHOPPING_PLAN_NOTES_MAX_LENGTH,
  SHOPPING_PLAN_ROOM_NOTE_MAX_LENGTH,
  SHOPPING_PLAN_TITLE_MAX_LENGTH,
  SHOPPING_PLAN_WATERING_INTERVAL_MAX,
  SHOPPING_PLAN_WATERING_INTERVAL_MIN,
} from '../shopping-plans.constants';

/**
 * DTO ngữ cảnh không gian của kế hoạch mua sắm (`spaceProfile`, `FR-031`, `data-model.md` §4.3 Bảng 13).
 */
export class ShoppingPlanSpaceProfileDto {
  @ApiPropertyOptional({
    enum: LightRequirement,
    example: LightRequirement.LOW_LIGHT,
    description: 'Điều kiện ánh sáng tại vị trí đặt cây',
  })
  @IsOptional()
  @IsEnum(LightRequirement)
  lightRequirement?: LightRequirement;

  @ApiPropertyOptional({
    example: true,
    description: 'Không gian có nuôi thú cưng (chó/mèo) hay không',
  })
  @IsOptional()
  @IsBoolean()
  hasPets?: boolean;

  @ApiPropertyOptional({
    example: 7,
    minimum: SHOPPING_PLAN_WATERING_INTERVAL_MIN,
    maximum: SHOPPING_PLAN_WATERING_INTERVAL_MAX,
    description: 'Tần suất tưới mong muốn (1–30 ngày/lần)',
  })
  @IsOptional()
  @IsInt()
  @Min(SHOPPING_PLAN_WATERING_INTERVAL_MIN)
  @Max(SHOPPING_PLAN_WATERING_INTERVAL_MAX)
  wateringIntervalDays?: number;

  @ApiPropertyOptional({
    example: 'Ban công hướng Bắc, có mái che',
    maxLength: SHOPPING_PLAN_ROOM_NOTE_MAX_LENGTH,
    description: 'Ghi chú bổ sung về phòng/vị trí đặt cây',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(SHOPPING_PLAN_ROOM_NOTE_MAX_LENGTH)
  roomNote?: string;
}

/**
 * DTO từng dòng sản phẩm trong kế hoạch mua sắm (`POST/PATCH /api/v1/shopping-plans`, `FR-031`, `BR-032`).
 */
export class ShoppingPlanItemInputDto {
  @ApiProperty({
    format: 'uuid',
    example: '30000000-0000-4000-8000-000000000001',
    description: 'UUID sản phẩm muốn đưa vào kế hoạch',
  })
  @IsUUID()
  productId: string;

  @ApiProperty({
    example: 2,
    minimum: SHOPPING_PLAN_ITEM_QUANTITY_MIN,
    maximum: SHOPPING_PLAN_ITEM_QUANTITY_MAX,
    description: 'Số lượng dự kiến (1–99)',
  })
  @IsInt()
  @Min(SHOPPING_PLAN_ITEM_QUANTITY_MIN)
  @Max(SHOPPING_PLAN_ITEM_QUANTITY_MAX)
  quantity: number;

  @ApiPropertyOptional({
    example: 'Cây chịu bóng tốt, an toàn với mèo',
    maxLength: SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH,
    description: 'Lý do Agent chọn sản phẩm này',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(SHOPPING_PLAN_ITEM_RATIONALE_MAX_LENGTH)
  rationale?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Tránh đặt sát luồng gió điều hòa'],
    maxItems: SHOPPING_PLAN_ITEM_WARNINGS_MAX,
    description: 'Danh sách cảnh báo kèm theo món hàng',
  })
  @IsOptional()
  @TransformString()
  @IsArray()
  @ArrayMaxSize(SHOPPING_PLAN_ITEM_WARNINGS_MAX)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(SHOPPING_PLAN_ITEM_WARNING_MAX_LENGTH, { each: true })
  warnings?: string[];
}

/**
 * DTO tạo mới kế hoạch mua sắm (`POST /api/v1/shopping-plans`, `T-405`, `FR-031`, `BR-032`).
 *
 * Lưu ý:
 * - KHÔNG gắn `@ArrayUnique` lên `items` để `ShoppingPlansService` kiểm tra trùng `productId`
 *   và ném đúng mã lỗi `400 DUPLICATE_PLAN_ITEM` (`BR-032`).
 * - KHÔNG khai báo `status`, `userId`, `convertedOrderId` để `ValidationPipe({ forbidNonWhitelisted: true })`
 *   chống mass assignment (`NFR-003`).
 */
export class CreateShoppingPlanDto {
  @ApiProperty({
    example: 'Combo ban công thiếu sáng an toàn cho mèo',
    maxLength: SHOPPING_PLAN_TITLE_MAX_LENGTH,
    description: 'Tiêu đề kế hoạch mua sắm',
  })
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SHOPPING_PLAN_TITLE_MAX_LENGTH)
  title: string;

  @ApiPropertyOptional({
    type: ShoppingPlanSpaceProfileDto,
    description: 'Ngữ cảnh không gian đặt cây',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => ShoppingPlanSpaceProfileDto)
  spaceProfile?: ShoppingPlanSpaceProfileDto;

  @ApiPropertyOptional({
    example: 1_000_000,
    minimum: SHOPPING_PLAN_BUDGET_MIN,
    description: 'Ngân sách dự kiến (VND, số nguyên dương)',
  })
  @IsOptional()
  @IsInt()
  @Min(SHOPPING_PLAN_BUDGET_MIN)
  @Max(Number.MAX_SAFE_INTEGER)
  budgetVnd?: number;

  @ApiPropertyOptional({
    example: 'Ưu tiên cây dễ chăm, giao vào cuối tuần',
    maxLength: SHOPPING_PLAN_NOTES_MAX_LENGTH,
    description: 'Ghi chú tổng quan của Agent/khách hàng',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(SHOPPING_PLAN_NOTES_MAX_LENGTH)
  notes?: string;

  @ApiProperty({
    type: [ShoppingPlanItemInputDto],
    minItems: SHOPPING_PLAN_ITEMS_MIN,
    maxItems: SHOPPING_PLAN_ITEMS_MAX,
    description: 'Danh sách 1–20 dòng sản phẩm (không được trùng productId)',
  })
  @IsArray()
  @ArrayMinSize(SHOPPING_PLAN_ITEMS_MIN)
  @ArrayMaxSize(SHOPPING_PLAN_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => ShoppingPlanItemInputDto)
  items: ShoppingPlanItemInputDto[];
}
