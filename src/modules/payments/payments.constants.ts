/**
 * Các hằng số phản hồi chuẩn của VNPay IPN (`T-207`, `FR-021`, `BR-023`, `api-specification.md`).
 */
export interface VnpayIpnResponsePayload {
  RspCode: string;
  Message: string;
}

export const VNPAY_SUCCESS_CODE = '00';

export const VNPAY_IPN_RESPONSES = {
  CONFIRM_SUCCESS: { RspCode: '00', Message: 'Confirm Success' },
  ORDER_NOT_FOUND: { RspCode: '01', Message: 'Order Not Found' },
  ORDER_ALREADY_CONFIRMED: { RspCode: '02', Message: 'Order Already Confirmed' },
  INVALID_AMOUNT: { RspCode: '04', Message: 'Invalid Amount' },
  INVALID_CHECKSUM: { RspCode: '97', Message: 'Invalid Checksum' },
  UNKNOWN_ERROR: { RspCode: '99', Message: 'Unknown Error' },
} as const satisfies Record<string, VnpayIpnResponsePayload>;
