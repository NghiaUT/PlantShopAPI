import 'reflect-metadata';
import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseEnv: Record<string, unknown> = {
    DATABASE_URL: 'postgresql://plantshop:plantshop@localhost:5432/plantshop',
    JWT_ACCESS_SECRET: 'access-secret',
    JWT_REFRESH_SECRET: 'refresh-secret',
    PUBLIC_BASE_URL: 'http://localhost:3000',
    UPLOAD_DIR: './uploads',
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
      VNP_TMN_CODE: '',
      SMTP_PORT: '',
    });

    expect(result.NODE_ENV).toBe('development');
    expect(result.PORT).toBe(3000);
    expect(result.AUTO_SEED).toBe(false);
    expect(result.VNP_TMN_CODE).toBeUndefined();
    expect(result.SMTP_PORT).toBeUndefined();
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
});
