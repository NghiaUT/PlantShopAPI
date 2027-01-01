import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { AgentScope } from '../../../common/enums/database.enums';
import {
  AGENT_SHIPPING_PHONE_REGEX,
  AGENT_TOKEN_ADDRESS_MAX_LENGTH,
  AGENT_TOKEN_ADDRESS_MIN_LENGTH,
  AGENT_TOKEN_ALLOWED_EXPIRY_DAYS,
  type AgentTokenExpiryDays,
  AGENT_TOKEN_MIN_ORDER_SUBTOTAL,
  AGENT_TOKEN_MIN_ORDERS_PER_DAY,
  AGENT_TOKEN_NAME_MAX_LENGTH,
  AGENT_TOKEN_PHONE_MAX_LENGTH,
  AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
  AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH,
  AGENT_TOKEN_SCOPES_MAX,
  AGENT_TOKEN_SCOPES_MIN,
} from '../agent-tokens.constants';

/**
 * DTO tạo mới Agent Personal Access Token (`POST /api/v1/agent-tokens`, `T-403`, `FR-029`, `BR-029`, `BR-030`).
 *
 * Lưu ý validation:
 * - Validation liên trường theo scope `order` (bắt buộc địa chỉ khi có `order`; chặn gửi
 *   hạn mức/địa chỉ/`allowUsePoints=true` khi không có `order`; kiểm tra trần cứng env
 *   `AGENT_HARD_MAX_ORDERS_PER_DAY` & `AGENT_HARD_MAX_ORDER_SUBTOTAL`) thực hiện trong
 *   `AgentTokensService.create()` để đọc cấu hình động từ `ConfigService` (`400 VALIDATION_ERROR`).
 * - KHÔNG khai báo các trường nhạy cảm (`userId`, `tokenHash`, `tokenPrefix`, `revokedAt`,
 *   `lastUsedAt`, `expiresAt`) để `ValidationPipe({ forbidNonWhitelisted: true })` chống mass assignment (`NFR-003`).
 */
export class CreateAgentTokenDto {
  @ApiProperty({
    example: 'Cursor Shopping Assistant',
    maxLength: AGENT_TOKEN_NAME_MAX_LENGTH,
    description: 'Tên gợi nhớ của Agent PAT trên Agent Hub',
  })
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(AGENT_TOKEN_NAME_MAX_LENGTH)
  name: string;

  @ApiProperty({
    enum: AgentScope,
    isArray: true,
    minItems: AGENT_TOKEN_SCOPES_MIN,
    maxItems: AGENT_TOKEN_SCOPES_MAX,
    uniqueItems: true,
    example: [AgentScope.READ, AgentScope.PLAN],
    description: 'Danh sách 1-3 scopes duy nhất trong read | plan | order',
  })
  @IsArray()
  @ArrayMinSize(AGENT_TOKEN_SCOPES_MIN)
  @ArrayMaxSize(AGENT_TOKEN_SCOPES_MAX)
  @ArrayUnique()
  @IsEnum(AgentScope, { each: true })
  scopes: AgentScope[];

  @ApiProperty({
    enum: [...AGENT_TOKEN_ALLOWED_EXPIRY_DAYS],
    example: 30,
    description: 'Thời hạn hiệu lực của token tính bằng ngày (chỉ chấp nhận 7, 30 hoặc 90)',
  })
  @IsInt()
  @IsIn([...AGENT_TOKEN_ALLOWED_EXPIRY_DAYS])
  expiresInDays: AgentTokenExpiryDays;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description:
      'Cho phép Agent sử dụng Green Points khi đặt đơn COD (chỉ được đặt true khi scopes chứa order)',
  })
  @IsOptional()
  @IsBoolean()
  allowUsePoints?: boolean;

  @ApiPropertyOptional({
    example: 3,
    minimum: AGENT_TOKEN_MIN_ORDERS_PER_DAY,
    description:
      'Hạn mức số đơn COD tối đa mỗi ngày theo GMT+7 (chỉ hợp lệ khi có scope order; mặc định env AGENT_DEFAULT_MAX_ORDERS_PER_DAY, tối đa AGENT_HARD_MAX_ORDERS_PER_DAY)',
  })
  @IsOptional()
  @IsInt()
  @Min(AGENT_TOKEN_MIN_ORDERS_PER_DAY)
  maxOrdersPerDay?: number;

  @ApiPropertyOptional({
    example: 2_000_000,
    minimum: AGENT_TOKEN_MIN_ORDER_SUBTOTAL,
    description:
      'Hạn mức subtotal (VND) tối đa mỗi đơn COD (chỉ hợp lệ khi có scope order; mặc định env AGENT_DEFAULT_MAX_ORDER_SUBTOTAL, tối đa AGENT_HARD_MAX_ORDER_SUBTOTAL)',
  })
  @IsOptional()
  @IsInt()
  @Min(AGENT_TOKEN_MIN_ORDER_SUBTOTAL)
  maxOrderSubtotal?: number;

  @ApiPropertyOptional({
    example: 'Nguyễn Văn A',
    minLength: AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH,
    maxLength: AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH,
    description: 'Tên người nhận cố định gắn với token (bắt buộc khi có scope order)',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MinLength(AGENT_TOKEN_RECEIVER_NAME_MIN_LENGTH)
  @MaxLength(AGENT_TOKEN_RECEIVER_NAME_MAX_LENGTH)
  shippingReceiverName?: string;

  @ApiPropertyOptional({
    example: '0912345678',
    maxLength: AGENT_TOKEN_PHONE_MAX_LENGTH,
    description:
      'Số điện thoại di động Việt Nam cố định gắn với token (bắt buộc khi có scope order)',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MaxLength(AGENT_TOKEN_PHONE_MAX_LENGTH)
  @Matches(AGENT_SHIPPING_PHONE_REGEX, {
    message: 'Số điện thoại phải là số di động Việt Nam hợp lệ',
  })
  shippingPhone?: string;

  @ApiPropertyOptional({
    example: '123 Đường Láng, Đống Đa, Hà Nội',
    minLength: AGENT_TOKEN_ADDRESS_MIN_LENGTH,
    maxLength: AGENT_TOKEN_ADDRESS_MAX_LENGTH,
    description: 'Địa chỉ giao hàng cố định gắn với token (bắt buộc khi có scope order)',
  })
  @IsOptional()
  @TransformString()
  @IsString()
  @MinLength(AGENT_TOKEN_ADDRESS_MIN_LENGTH)
  @MaxLength(AGENT_TOKEN_ADDRESS_MAX_LENGTH)
  shippingAddress?: string;
}
