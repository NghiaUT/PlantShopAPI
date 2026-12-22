import { hmacSha512Hex } from './crypto.util';

const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export interface MockVnpayIpnInput {
  tmnCode: string;
  orderId: string;
  vnpTxnRef: string;
  totalAmount: number;
  mode: 'success' | 'fail';
  now?: Date;
  transactionNo?: string;
}

/**
 * Format `Date` sang chuỗi `yyyyMMddHHmmss` theo múi giờ `Asia/Ho_Chi_Minh` (`GMT+7`, `ADR-005`).
 */
export function formatVnpayDateGmt7(date: Date): string {
  const gmt7 = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (value: number): string => String(value).padStart(2, '0');

  const year = gmt7.getUTCFullYear();
  const month = pad(gmt7.getUTCMonth() + 1);
  const day = pad(gmt7.getUTCDate());
  const hours = pad(gmt7.getUTCHours());
  const minutes = pad(gmt7.getUTCMinutes());
  const seconds = pad(gmt7.getUTCSeconds());

  return `${year}${month}${day}${hours}${minutes}${seconds}`;
}

/**
 * Chuẩn hóa `clientIp` sang địa chỉ IPv4 hợp lệ cho `vnp_IpAddr` (gỡ `::ffff:`, lấy IP đầu tiên nếu qua proxy, fallback `'127.0.0.1'`).
 */
export function normalizeVnpayIpAddr(clientIp?: string): string {
  if (!clientIp) {
    return '127.0.0.1';
  }

  const firstEntry = clientIp.split(',')[0]?.trim() ?? '';
  if (!firstEntry) {
    return '127.0.0.1';
  }

  const normalized = firstEntry.replace(/^::ffff:/i, '');
  const match = IPV4_REGEX.exec(normalized);
  if (!match) {
    return '127.0.0.1';
  }

  const octets = match.slice(1, 5).map((segment) => Number(segment));
  const isValidIpv4 = octets.every(
    (octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255,
  );
  return isValidIpv4 ? normalized : '127.0.0.1';
}

/**
 * Sắp xếp tham số VNPay theo thứ tự từ điển tăng dần (loại `vnp_SecureHash` & `vnp_SecureHashType`) và encode bằng `URLSearchParams`.
 */
export function buildSortedVnpayQueryString(params: Record<string, string>): string {
  const sortedParams = new URLSearchParams();
  const sortedKeys = Object.keys(params)
    .filter((key) => key !== 'vnp_SecureHash' && key !== 'vnp_SecureHashType')
    .sort();

  for (const key of sortedKeys) {
    sortedParams.append(key, params[key]);
  }

  return sortedParams.toString();
}

/**
 * Ký bộ tham số VNPay bằng `HMAC-SHA512` và trả về `{ queryString, secureHash }`.
 */
export function signVnpayParams(
  params: Record<string, string>,
  hashSecret: string,
): { queryString: string; secureHash: string } {
  const queryString = buildSortedVnpayQueryString(params);
  const secureHash = hmacSha512Hex(hashSecret, queryString);
  return { queryString, secureHash };
}

/**
 * Tạo bộ tham số query VNPay IPN giả lập phục vụ CLI `vnpay:mock-ipn` và kiểm thử chữ ký.
 */
export function buildMockVnpayIpnParams(input: MockVnpayIpnInput): Record<string, string> {
  const isSuccess = input.mode === 'success';
  const transactionNo =
    input.transactionNo ??
    (isSuccess ? String(Math.floor(10_000_000 + Math.random() * 90_000_000)) : '0');

  return {
    vnp_TmnCode: input.tmnCode,
    vnp_Amount: String(input.totalAmount * 100),
    vnp_TxnRef: input.vnpTxnRef,
    vnp_OrderInfo: `Thanh toan don hang ${input.orderId}`,
    vnp_ResponseCode: isSuccess ? '00' : '24',
    vnp_TransactionStatus: isSuccess ? '00' : '02',
    vnp_TransactionNo: transactionNo,
    vnp_PayDate: formatVnpayDateGmt7(input.now ?? new Date()),
    vnp_BankCode: 'NCB',
    vnp_CardType: 'ATM',
  };
}
