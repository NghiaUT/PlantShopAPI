import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import {
  SHOPPING_PLAN_BUDGET_MIN,
  SHOPPING_PLAN_ITEMS_MAX,
  SHOPPING_PLAN_ITEMS_MIN,
  SHOPPING_PLAN_NOTES_MAX_LENGTH,
  SHOPPING_PLAN_TITLE_MAX_LENGTH,
} from '../shopping-plans.constants';
import { ShoppingPlanItemInputDto, ShoppingPlanSpaceProfileDto } from './create-shopping-plan.dto';

/**
 * DTO cập nhật kế hoạch mua sắm đang ở trạng thái `DRAFT` (`PATCH /api/v1/shopping-plans/:id`,
 * `T-405`, `FR-031`, `BR-032`).
 *
 * Lưu ý:
 * - Nếu truyền `items`, toàn bộ danh sách món của plan sẽ được thay thế sau khi kiểm tra trùng
 *   (`400 DUPLICATE_PLAN_ITEM`) và sản phẩm khả dụng (`400 PRODUCT_NOT_AVAILABLE`).
 * - Cho phép gửi `spaceProfile: null`, `budgetVnd: null`, `notes: null` để xóa giá trị tùy chọn.
 * - KHÔNG khai báo `status`, `userId`, `convertedOrderId` để chống mass assignment (`NFR-003`).
 */
export class UpdateShoppingPlanDto {
  @ApiPropertyOptional({
    example: 'Combo ban công thiếu sáng (đã điều chỉnh)',
    maxLength: SHOPPING_PLAN_TITLE_MAX_LENGTH,
    description: 'Tiêu đề kế hoạch mới',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(SHOPPING_PLAN_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional({
    type: ShoppingPlanSpaceProfileDto,
    nullable: true,
    description: 'Ngữ cảnh không gian mới (truyền null để xóa)',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @ValidateNested()
  @Type(() => ShoppingPlanSpaceProfileDto)
  spaceProfile?: ShoppingPlanSpaceProfileDto | null;

  @ApiPropertyOptional({
    example: 1_200_000,
    minimum: SHOPPING_PLAN_BUDGET_MIN,
    nullable: true,
    description: 'Ngân sách dự kiến mới (VND, số nguyên dương; truyền null để xóa)',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @IsInt()
  @Min(SHOPPING_PLAN_BUDGET_MIN)
  @Max(Number.MAX_SAFE_INTEGER)
  budgetVnd?: number | null;

  @ApiPropertyOptional({
    example: 'Đã đổi sang chậu cỡ vừa',
    maxLength: SHOPPING_PLAN_NOTES_MAX_LENGTH,
    nullable: true,
    description: 'Ghi chú tổng quan mới (truyền null để xóa)',
  })
  @IsOptional()
  @ValidateIf((_, value: unknown) => value !== null)
  @TransformString()
  @IsString()
  @MaxLength(SHOPPING_PLAN_NOTES_MAX_LENGTH)
  notes?: string | null;

  @ApiPropertyOptional({
    type: [ShoppingPlanItemInputDto],
    minItems: SHOPPING_PLAN_ITEMS_MIN,
    maxItems: SHOPPING_PLAN_ITEMS_MAX,
    description: 'Danh sách 1–20 dòng sản phẩm thay thế toàn bộ danh sách hiện tại',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMinSize(SHOPPING_PLAN_ITEMS_MIN)
  @ArrayMaxSize(SHOPPING_PLAN_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => ShoppingPlanItemInputDto)
  items?: ShoppingPlanItemInputDto[];
}
