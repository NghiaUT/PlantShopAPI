import { config as loadEnv } from 'dotenv';
import { Client } from 'pg';
import { buildMockVnpayIpnParams, signVnpayParams } from '../src/common/utils/vnpay.util';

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

    const vnpParams = buildMockVnpayIpnParams({
      tmnCode: vnpTmnCode,
      orderId: order.id,
      vnpTxnRef: order.vnp_txn_ref,
      totalAmount: Number(order.total_amount),
      mode,
    });

    const { queryString, secureHash } = signVnpayParams(vnpParams, vnpHashSecret);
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
