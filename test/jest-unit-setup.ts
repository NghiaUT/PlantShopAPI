const UNIT_TEST_ENV_DEFAULTS: Readonly<Record<string, string>> = {
  DATABASE_URL: 'postgresql://plantshop:plantshop@localhost:5432/plantshop_unit_test',
  JWT_ACCESS_SECRET: 'unit-test-jwt-access-secret',
  JWT_REFRESH_SECRET: 'unit-test-jwt-refresh-secret',
  PUBLIC_BASE_URL: 'http://localhost:3000',
  UPLOAD_DIR: './uploads',
  VNP_TMN_CODE: 'DEMO_TMN_CODE',
  VNP_HASH_SECRET: 'unit-test-vnpay-hash-secret',
  VNP_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
  VNP_RETURN_URL: 'http://localhost:3000/api/v1/payments/vnpay-return',
};

for (const [key, value] of Object.entries(UNIT_TEST_ENV_DEFAULTS)) {
  if (!process.env[key]) {
    process.env[key] = value;
  }
}
