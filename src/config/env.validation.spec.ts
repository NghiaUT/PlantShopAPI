import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseEnv: Record<string, unknown> = {
    DATABASE_URL: 'postgresql://plantshop:plantshop@localhost:5432/plantshop',
    JWT_ACCESS_SECRET: 'access-secret',
    JWT_REFRESH_SECRET: 'refresh-secret',
    PUBLIC_BASE_URL: 'http://localhost:3000',
    UPLOAD_DIR: './uploads',
    VNP_TMN_CODE: 'DEMO_TMN_CODE',
    VNP_HASH_SECRET: 'demo-vnpay-hash-secret-change-me',
    VNP_URL: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    VNP_RETURN_URL: 'http://localhost:3000/api/v1/payments/vnpay-return',
  };

  it('applies defaults for optional variables when omitted', () => {
    const result = validateEnv(baseEnv);

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(3000);
    expect(result.TZ).toBe('Asia/Ho_Chi_Minh');
    expect(result.CORS_ORIGINS).toBe('*');
    expect(result.AUTO_SEED).toBe(false);
    expect(result.JWT_ACCESS_EXPIRES).toBe('15m');
    expect(result.JWT_REFRESH_EXPIRES).toBe('1d');
  });

  it('ignores empty-string optional variables so defaults or undefined apply', () => {
    const result = validateEnv({
      ...baseEnv,
      NODE_ENV: '',
      PORT: '',
      AUTO_SEED: '',
      SMTP_HOST: '',
      SMTP_PORT: '',
      GOOGLE_CLIENT_ID: '',
    });

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(3000);
    expect(result.AUTO_SEED).toBe(false);
    expect(result.SMTP_HOST).toBeUndefined();
    expect(result.SMTP_PORT).toBeUndefined();
    expect(result.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('rejects missing or empty required VNPAY variables', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        VNP_TMN_CODE: '',
        VNP_HASH_SECRET: '',
        VNP_URL: '',
        VNP_RETURN_URL: '',
      }),
    ).toThrow(/VNP_TMN_CODE.*VNP_HASH_SECRET.*VNP_URL.*VNP_RETURN_URL/s);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('parses AUTO_SEED=%s to boolean %s', (rawValue, expected) => {
    const result = validateEnv({ ...baseEnv, AUTO_SEED: rawValue });
    expect(result.AUTO_SEED).toBe(expected);
  });

  it('rejects invalid AUTO_SEED string and empty required DATABASE_URL', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        DATABASE_URL: '',
        AUTO_SEED: 'yes',
      }),
    ).toThrow(/DATABASE_URL.*AUTO_SEED/s);
  });

  it('rejects identical JWT_ACCESS_SECRET and JWT_REFRESH_SECRET', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        JWT_ACCESS_SECRET: 'same-secret',
        JWT_REFRESH_SECRET: 'same-secret',
      }),
    ).toThrow('JWT access and refresh secret must be distinguished');
  });

  it('validates JWT_ACCESS_EXPIRES and JWT_REFRESH_EXPIRES duration format', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        JWT_ACCESS_EXPIRES: '15min',
      }),
    ).toThrow(/JWT_ACCESS_EXPIRES/);

    expect(() =>
      validateEnv({
        ...baseEnv,
        JWT_REFRESH_EXPIRES: '1day',
      }),
    ).toThrow(/JWT_REFRESH_EXPIRES/);

    const valid = validateEnv({
      ...baseEnv,
      JWT_ACCESS_EXPIRES: '900s',
      JWT_REFRESH_EXPIRES: '7d',
    });
    expect(valid.JWT_ACCESS_EXPIRES).toBe('900s');
    expect(valid.JWT_REFRESH_EXPIRES).toBe('7d');
  });

  it('validates .env.example out-of-the-box with all required Phase 1-3 keys', () => {
    const envExamplePath = resolve(process.cwd(), '.env.example');
    const rawContent = readFileSync(envExamplePath, 'utf8');
    const parsed: Record<string, string> = {};

    for (const rawLine of rawContent.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) {
        continue;
      }
      const eqIdx = line.indexOf('=');
      if (eqIdx > 0) {
        parsed[line.slice(0, eqIdx).trim()] = line.slice(eqIdx + 1).trim();
      }
    }

    const result = validateEnv(parsed);

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(3000);
    expect(result.TZ).toBe('Asia/Ho_Chi_Minh');
    expect(result.AUTO_SEED).toBe(false);
    expect(result.JWT_ACCESS_SECRET).not.toBe(result.JWT_REFRESH_SECRET);
    expect(result.VNP_TMN_CODE).toBeTruthy();
    expect(result.VNP_HASH_SECRET).toBeTruthy();
    expect(result.VNP_URL).toBeTruthy();
    expect(result.VNP_RETURN_URL).toBeTruthy();
    expect(result.SMTP_HOST).toBe('localhost');
    expect(result.SMTP_PORT).toBe(1025);
    expect(result.GOOGLE_CLIENT_ID).toBeUndefined();
  });
});
