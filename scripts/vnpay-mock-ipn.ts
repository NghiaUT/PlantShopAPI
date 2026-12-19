import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';
import { hmacSha512Hex } from '../src/common/utils/crypto.util';

export type MockIpnMode = 'success' | 'fail';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface OrderRow {
  id: string;
  payment_method: string;
  total_amount: string | number;
  vnp_txn_ref: string | null;
}

/**
 * CLI script mô phỏng VNPay IPN local bằng chữ ký HMAC-SHA512 thật (`T-208`, `NFR-015`, `ADR-009`).
 *
 * Cách dùng:
 * - `npm run vnpay:mock-ipn -- <orderId> [success|fail]`
 *   (mặc định mode là `success`).
 */
function parseCliArgs(argv: string[]): { orderId: string; mode: MockIpnMode } {
  const orderId = argv[0]?.trim() ?? '';
  const modeRaw = (argv[1] ?? 'success').trim();

  if (!UUID_REGEX.test(orderId) || (modeRaw !== 'success' && modeRaw !== 'fail')) {
    console.error('Usage: npm run vnpay:mock-ipn -- <orderId> [success|fail]');
    throw new Error(`Invalid arguments: orderId="${orderId}", mode="${modeRaw}"`);
  }

  return { orderId, mode: modeRaw };
}

function formatVnpayDateGmt7(date: Date): string {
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

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

async function run(): Promise<void> {
  loadEnv();

  const { orderId, mode } = parseCliArgs(process.argv.slice(2));
  const databaseUrl = requireEnv('DATABASE_URL');
  const vnpTmnCode = requireEnv('VNP_TMN_CODE');
  const vnpHashSecret = requireEnv('VNP_HASH_SECRET');
  const baseUrl = (
    process.env.API_BASE_URL ?? `http://localhost:${process.env.PORT ?? 3000}`
  ).replace(/\/+$/, '');

  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const result = await client.query<OrderRow>(
      'SELECT id, payment_method, total_amount, vnp_txn_ref FROM orders WHERE id = $1',
      [orderId],
    );

    const order = result.rows[0];
    if (!order) {
      throw new Error(`Order ${orderId} not found`);
    }

    if (order.payment_method !== 'VNPAY') {
      throw new Error(
        `Order ${orderId} is not a VNPAY order (payment_method=${order.payment_method})`,
      );
    }

    if (!order.vnp_txn_ref) {
      throw new Error(`Order ${orderId} has no vnp_txn_ref`);
    }

    const isSuccess = mode === 'success';
    const vnpParams: Record<string, string> = {
      vnp_TmnCode: vnpTmnCode,
      vnp_Amount: String(Number(order.total_amount) * 100),
      vnp_TxnRef: order.vnp_txn_ref,
      vnp_OrderInfo: `Thanh toan don hang ${order.id}`,
      vnp_ResponseCode: isSuccess ? '00' : '24',
      vnp_TransactionStatus: isSuccess ? '00' : '02',
      vnp_TransactionNo: isSuccess
        ? String(Math.floor(10_000_000 + Math.random() * 90_000_000))
        : '0',
      vnp_PayDate: formatVnpayDateGmt7(new Date()),
      vnp_BankCode: 'NCB',
      vnp_CardType: 'ATM',
    };

    const sortedParams = new URLSearchParams();
    for (const key of Object.keys(vnpParams).sort()) {
      sortedParams.append(key, vnpParams[key]);
    }

    const queryString = sortedParams.toString();
    const secureHash = hmacSha512Hex(vnpHashSecret, queryString);
    const url = `${baseUrl}/api/v1/payments/vnpay-ipn?${queryString}&vnp_SecureHash=${secureHash}`;

    const response = await fetch(url);
    const bodyText = await response.text();
    console.log(`HTTP ${response.status} ${bodyText}`);

    if (response.status !== 200) {
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

if (require.main === module) {
  run().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
