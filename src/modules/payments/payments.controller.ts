import { Controller, Get, HttpCode, HttpStatus, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { BypassEnvelope } from '../../common/decorators/bypass-envelope.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { VnpayIpnResponseDto, VnpayReturnResponseDto } from './dto/vnpay-response.dto';
import { PaymentsService, type VnpayRawQuery } from './payments.service';

/**
 * Controller xử lý các callback công khai từ VNPay (`T-207`, `FR-021`, `FR-022`, `api-specification.md`).
 *
 * Lưu ý quan trọng về ValidationPipe:
 * Global `ValidationPipe` bật `whitelist: true, forbidNonWhitelisted: true`.
 * Do VNPay gửi nhiều tham số `vnp_*` động, giữ `@Query() query: VnpayRawQuery` (kiểu `Object` / `Record`)
 * để không bị `forbidNonWhitelisted` từ chối trước khi vào `PaymentsService`.
 */
@ApiTags('Payments')
@Public()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get('vnpay-return')
  @ApiOperation({
    summary: 'VNPay Return URL (chỉ verify chữ ký và đọc trạng thái đơn, không sửa DB)',
  })
  @ApiQuery({ name: 'vnp_TxnRef', required: false, description: 'Mã giao dịch đơn hàng VNPay' })
  @ApiQuery({
    name: 'vnp_Amount',
    required: false,
    description: 'Số tiền thanh toán nhân 100 (VND * 100)',
  })
  @ApiQuery({
    name: 'vnp_ResponseCode',
    required: false,
    description: 'Mã phản hồi từ VNPay ("00" = thành công)',
  })
  @ApiQuery({
    name: 'vnp_TransactionStatus',
    required: false,
    description: 'Trạng thái giao dịch từ VNPay ("00" = thành công)',
  })
  @ApiQuery({
    name: 'vnp_SecureHash',
    required: false,
    description: 'Chữ ký HMAC-SHA512 của toàn bộ tham số vnp_*',
  })
  @ApiOkResponse({ type: VnpayReturnResponseDto })
  @ApiBadRequestResponse({ description: 'VALIDATION_ERROR (sai chữ ký HMAC-SHA512)' })
  @ApiNotFoundResponse({ description: 'NOT_FOUND (không tìm thấy đơn theo vnp_TxnRef)' })
  vnpayReturn(@Query() query: VnpayRawQuery): Promise<VnpayReturnResponseDto> {
    return this.paymentsService.handleVnpayReturn(query);
  }

  @Get('vnpay-ipn')
  @BypassEnvelope()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'VNPay IPN Webhook (bypass envelope & filter, luôn trả HTTP 200 { RspCode, Message })',
  })
  @ApiQuery({ name: 'vnp_TxnRef', required: false, description: 'Mã giao dịch đơn hàng VNPay' })
  @ApiQuery({
    name: 'vnp_Amount',
    required: false,
    description: 'Số tiền thanh toán nhân 100 (VND * 100)',
  })
  @ApiQuery({
    name: 'vnp_ResponseCode',
    required: false,
    description: 'Mã phản hồi từ VNPay ("00" = thành công)',
  })
  @ApiQuery({
    name: 'vnp_TransactionStatus',
    required: false,
    description: 'Trạng thái giao dịch từ VNPay ("00" = thành công)',
  })
  @ApiQuery({
    name: 'vnp_SecureHash',
    required: false,
    description: 'Chữ ký HMAC-SHA512 của toàn bộ tham số vnp_*',
  })
  @ApiOkResponse({ type: VnpayIpnResponseDto })
  vnpayIpn(@Query() query: VnpayRawQuery): Promise<VnpayIpnResponseDto> {
    return this.paymentsService.handleVnpayIpn(query);
  }
}
