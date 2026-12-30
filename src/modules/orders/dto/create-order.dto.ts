import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { TransformString } from '../../../common/decorators/transform-string.decorator';
import { PaymentMethod } from '../../../common/enums/database.enums';
import {
  ORDER_ADDRESS_MAX_LENGTH,
  ORDER_ITEM_QUANTITY_MAX,
  ORDER_ITEM_QUANTITY_MIN,
  ORDER_ITEMS_MAX,
  ORDER_ITEMS_MIN,
  ORDER_PHONE_MAX_LENGTH,
  ORDER_RECEIVER_NAME_MAX_LENGTH,
  VIETNAM_PHONE_REGEX,
} from '../orders.constants';

/**
 * DTO từng dòng sản phẩm khi tạo đơn hàng (`POST /api/v1/orders`, `T-114`, `FR-016`, `BR-020`).
 */
export class CreateOrderItemDto {
  @ApiProperty({
    format: 'uuid',
    example: '30000000-0000-4000-8000-000000000001',
    description: 'UUID sản phẩm muốn đặt mua',
  })
  @IsUUID()
  productId: string;

  @ApiProperty({
    example: 2,
    minimum: ORDER_ITEM_QUANTITY_MIN,
    maximum: ORDER_ITEM_QUANTITY_MAX,
    description: 'Số lượng đặt mua (1-99)',
  })
  @IsInt()
  @Min(ORDER_ITEM_QUANTITY_MIN)
  @Max(ORDER_ITEM_QUANTITY_MAX)
  quantity: number;
}

/**
 * DTO tạo đơn hàng mới (`POST /api/v1/orders`, `T-114`, `FR-016`, `BR-020`, `NFR-003`).
 *
 * Lưu ý quan trọng:
 * - KHÔNG gắn `@ArrayUnique` trên `items` vì `ValidationPipe` sẽ trả `400 VALIDATION_ERROR`
 *   thay vì `400 DUPLICATE_ORDER_ITEM`; việc kiểm tra trùng `productId` phải thực hiện
 *   trong `OrdersService.createCustomerOrder()` để ném `ERROR_CODES.DUPLICATE_ORDER_ITEM`.
 * - KHÔNG khai báo các trường nhạy cảm (`userId`, `orderStatus`, `paymentStatus`, `subtotal`,
 *   `shippingFee`, `discountAmount`, `totalAmount`, `earnedPoints`, `isPointsAwarded`,
 *   `cancelledBy`, `cancelReason`) để `ValidationPipe({ forbidNonWhitelisted: true })`
 *   chống mass assignment (`NFR-003`).
 */
export class CreateOrderDto {
  @ApiPropertyOptional({
    type: [CreateOrderItemDto],
    minItems: ORDER_ITEMS_MIN,
    maxItems: ORDER_ITEMS_MAX,
    description:
      'Danh sách 1-20 dòng sản phẩm (bắt buộc với Web JWT; cấm truyền khi đặt qua Agent PAT)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsArray()
  @ArrayMinSize(ORDER_ITEMS_MIN)
  @ArrayMaxSize(ORDER_ITEMS_MAX)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items?: CreateOrderItemDto[];

  @ApiPropertyOptional({
    example: 'Nguyễn Văn A',
    maxLength: ORDER_RECEIVER_NAME_MAX_LENGTH,
    description: 'Tên người nhận hàng (bắt buộc với Web JWT; cấm truyền khi đặt qua Agent PAT)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_RECEIVER_NAME_MAX_LENGTH)
  receiverName?: string;

  @ApiPropertyOptional({
    example: '0912345678',
    maxLength: ORDER_PHONE_MAX_LENGTH,
    description:
      'Số điện thoại di động Việt Nam hợp lệ (bắt buộc với Web JWT; cấm truyền khi đặt qua Agent PAT)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @TransformString()
  @IsString()
  @MaxLength(ORDER_PHONE_MAX_LENGTH)
  @Matches(VIETNAM_PHONE_REGEX, {
    message: 'Số điện thoại phải là số di động Việt Nam hợp lệ',
  })
  phone?: string;

  @ApiPropertyOptional({
    example: '123 Đường Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
    maxLength: ORDER_ADDRESS_MAX_LENGTH,
    description:
      'Địa chỉ giao hàng đầy đủ (bắt buộc với Web JWT; cấm truyền khi đặt qua Agent PAT)',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @TransformString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(ORDER_ADDRESS_MAX_LENGTH)
  address?: string;

  @ApiPropertyOptional({
    enum: PaymentMethod,
    default: PaymentMethod.COD,
    description: 'Phương thức thanh toán (COD hoặc VNPAY)',
  })
  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod = PaymentMethod.COD;

  @ApiPropertyOptional({
    type: Number,
    default: 0,
    minimum: 0,
    description:
      'Số điểm Green Points sử dụng (mặc định 0; 1 điểm = 1.000đ, tối đa floor(subtotal / 10.000))',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  usedPoints?: number = 0;

  @ApiPropertyOptional({
    format: 'uuid',
    example: '70000000-0000-4000-8000-000000000001',
    description:
      'UUID kế hoạch mua sắm (Shopping Plan ở trạng thái DRAFT) cần liên kết và chuyển sang CONVERTED trong cùng transaction đặt đơn',
  })
  @ValidateIf((_obj, value: unknown) => value !== undefined)
  @IsUUID('4')
  shoppingPlanId?: string;
}
