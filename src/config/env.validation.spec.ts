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

  describe('Phase 4 Agent-Native & MCP variables (T-401)', () => {
    const readEnvExampleMap = (): Record<string, string> => {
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

      return parsed;
    };

    it('applies Phase 4 defaults when FRONTEND_BASE_URL, MCP_PUBLIC_URL, and AGENT_* variables are omitted (NFR-016, BR-030, ADR-017)', () => {
      const result = validateEnv(baseEnv);

      expect(result.FRONTEND_BASE_URL).toBe('http://localhost:5173');
      expect(result.MCP_PUBLIC_URL).toBe('http://localhost:3001/mcp');
      expect(result.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE).toBe(60);
      expect(result.AGENT_DEFAULT_MAX_ORDERS_PER_DAY).toBe(3);
      expect(result.AGENT_HARD_MAX_ORDERS_PER_DAY).toBe(10);
      expect(result.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL).toBe(2_000_000);
      expect(result.AGENT_HARD_MAX_ORDER_SUBTOTAL).toBe(5_000_000);
    });

    it('falls back to Phase 4 defaults when optional Phase 4 variables are empty strings or undefined', () => {
      const result = validateEnv({
        ...baseEnv,
        FRONTEND_BASE_URL: '',
        MCP_PUBLIC_URL: undefined,
        AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: '',
        AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '',
        AGENT_HARD_MAX_ORDERS_PER_DAY: undefined,
        AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '',
        AGENT_HARD_MAX_ORDER_SUBTOTAL: '',
      });

      expect(result.FRONTEND_BASE_URL).toBe('http://localhost:5173');
      expect(result.MCP_PUBLIC_URL).toBe('http://localhost:3001/mcp');
      expect(result.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE).toBe(60);
      expect(result.AGENT_DEFAULT_MAX_ORDERS_PER_DAY).toBe(3);
      expect(result.AGENT_HARD_MAX_ORDERS_PER_DAY).toBe(10);
      expect(result.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL).toBe(2_000_000);
      expect(result.AGENT_HARD_MAX_ORDER_SUBTOTAL).toBe(5_000_000);
    });

    it.each([
      {
        name: 'custom HTTPS URLs and strict default < hard limits',
        overrides: {
          FRONTEND_BASE_URL: 'https://shop.plantshop.vn',
          MCP_PUBLIC_URL: 'https://mcp.plantshop.vn/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: '120',
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '5',
          AGENT_HARD_MAX_ORDERS_PER_DAY: '20',
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '3000000',
          AGENT_HARD_MAX_ORDER_SUBTOTAL: '10000000',
        },
        expected: {
          FRONTEND_BASE_URL: 'https://shop.plantshop.vn',
          MCP_PUBLIC_URL: 'https://mcp.plantshop.vn/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: 120,
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: 5,
          AGENT_HARD_MAX_ORDERS_PER_DAY: 20,
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: 3_000_000,
          AGENT_HARD_MAX_ORDER_SUBTOTAL: 10_000_000,
        },
      },
      {
        name: 'Docker service hostnames without TLD and default === hard cap boundary',
        overrides: {
          FRONTEND_BASE_URL: 'http://frontend:5173',
          MCP_PUBLIC_URL: 'http://mcp-server:3001/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: '1',
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '5',
          AGENT_HARD_MAX_ORDERS_PER_DAY: '5',
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '2500000',
          AGENT_HARD_MAX_ORDER_SUBTOTAL: '2500000',
        },
        expected: {
          FRONTEND_BASE_URL: 'http://frontend:5173',
          MCP_PUBLIC_URL: 'http://mcp-server:3001/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: 1,
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: 5,
          AGENT_HARD_MAX_ORDERS_PER_DAY: 5,
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: 2_500_000,
          AGENT_HARD_MAX_ORDER_SUBTOTAL: 2_500_000,
        },
      },
      {
        name: 'minimum valid lower bounds (1 order/day, 1000 VND subtotal)',
        overrides: {
          FRONTEND_BASE_URL: 'http://127.0.0.1:5173',
          MCP_PUBLIC_URL: 'http://127.0.0.1:3001/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: '1',
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '1',
          AGENT_HARD_MAX_ORDERS_PER_DAY: '1',
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '1000',
          AGENT_HARD_MAX_ORDER_SUBTOTAL: '1000',
        },
        expected: {
          FRONTEND_BASE_URL: 'http://127.0.0.1:5173',
          MCP_PUBLIC_URL: 'http://127.0.0.1:3001/mcp',
          AGENT_TOKEN_RATE_LIMIT_PER_MINUTE: 1,
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: 1,
          AGENT_HARD_MAX_ORDERS_PER_DAY: 1,
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: 1_000,
          AGENT_HARD_MAX_ORDER_SUBTOTAL: 1_000,
        },
      },
    ])('accepts valid custom overrides for Phase 4 variables: $name', ({ overrides, expected }) => {
      const result = validateEnv({
        ...baseEnv,
        ...overrides,
      });

      expect(result.FRONTEND_BASE_URL).toBe(expected.FRONTEND_BASE_URL);
      expect(result.MCP_PUBLIC_URL).toBe(expected.MCP_PUBLIC_URL);
      expect(result.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE).toBe(
        expected.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE,
      );
      expect(result.AGENT_DEFAULT_MAX_ORDERS_PER_DAY).toBe(
        expected.AGENT_DEFAULT_MAX_ORDERS_PER_DAY,
      );
      expect(result.AGENT_HARD_MAX_ORDERS_PER_DAY).toBe(expected.AGENT_HARD_MAX_ORDERS_PER_DAY);
      expect(result.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL).toBe(
        expected.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL,
      );
      expect(result.AGENT_HARD_MAX_ORDER_SUBTOTAL).toBe(expected.AGENT_HARD_MAX_ORDER_SUBTOTAL);
    });

    it.each([
      ['FRONTEND_BASE_URL', 'localhost:5173'],
      ['FRONTEND_BASE_URL', 'ftp://localhost:5173'],
      ['FRONTEND_BASE_URL', 'javascript:alert(1)'],
      ['FRONTEND_BASE_URL', 'not-a-url'],
      ['FRONTEND_BASE_URL', 'http://'],
      ['FRONTEND_BASE_URL', '   '],
      ['FRONTEND_BASE_URL', 12345],
      ['MCP_PUBLIC_URL', 'localhost:3001/mcp'],
      ['MCP_PUBLIC_URL', 'ws://localhost:3001/mcp'],
      ['MCP_PUBLIC_URL', 'ftp://mcp.plantshop.vn/mcp'],
      ['MCP_PUBLIC_URL', 'not-a-url'],
      ['MCP_PUBLIC_URL', 'https://'],
      ['MCP_PUBLIC_URL', '   '],
      ['MCP_PUBLIC_URL', 3001],
    ])('rejects invalid %s=%p (missing protocol, non-http(s), malformed)', (key, invalidValue) => {
      expect(() =>
        validateEnv({
          ...baseEnv,
          [key]: invalidValue,
        }),
      ).toThrow(new RegExp(key));
    });

    it.each([
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', '0'],
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', '-1'],
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', '1.5'],
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', 'abc'],
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', '   '],
      ['AGENT_TOKEN_RATE_LIMIT_PER_MINUTE', 'Infinity'],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', '0'],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', '-3'],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', '2.5'],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', 'three'],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', '   '],
      ['AGENT_DEFAULT_MAX_ORDERS_PER_DAY', 'Infinity'],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', '0'],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', '-10'],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', '10.2'],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', 'ten'],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', '   '],
      ['AGENT_HARD_MAX_ORDERS_PER_DAY', 'Infinity'],
    ])('rejects invalid %s=%p (<= 0, float, non-numeric)', (key, invalidValue) => {
      expect(() =>
        validateEnv({
          ...baseEnv,
          [key]: invalidValue,
        }),
      ).toThrow(new RegExp(key));
    });

    it.each([
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', '0'],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', '-1000'],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', '999'],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', '1000.5'],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', 'two-million'],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', '   '],
      ['AGENT_DEFAULT_MAX_ORDER_SUBTOTAL', 'Infinity'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', '0'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', '-5000000'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', '999'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', '5000000.5'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', 'five-million'],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', '   '],
      ['AGENT_HARD_MAX_ORDER_SUBTOTAL', 'Infinity'],
    ])('rejects invalid %s=%p (< 1000, float, non-numeric)', (key, invalidValue) => {
      expect(() =>
        validateEnv({
          ...baseEnv,
          [key]: invalidValue,
        }),
      ).toThrow(new RegExp(key));
    });

    it.each([
      {
        name: 'explicit default > explicit hard cap',
        overrides: {
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '11',
          AGENT_HARD_MAX_ORDERS_PER_DAY: '10',
        },
      },
      {
        name: 'custom default > built-in hard cap default (10)',
        overrides: {
          AGENT_DEFAULT_MAX_ORDERS_PER_DAY: '11',
        },
      },
      {
        name: 'built-in default (3) > custom hard cap',
        overrides: {
          AGENT_HARD_MAX_ORDERS_PER_DAY: '2',
        },
      },
    ])(
      'rejects AGENT_DEFAULT_MAX_ORDERS_PER_DAY greater than AGENT_HARD_MAX_ORDERS_PER_DAY ($name, BR-030)',
      ({ overrides }) => {
        expect(() =>
          validateEnv({
            ...baseEnv,
            ...overrides,
          }),
        ).toThrow('AGENT_DEFAULT_MAX_ORDERS_PER_DAY must not exceed AGENT_HARD_MAX_ORDERS_PER_DAY');
      },
    );

    it.each([
      {
        name: 'explicit default > explicit hard cap',
        overrides: {
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '6000000',
          AGENT_HARD_MAX_ORDER_SUBTOTAL: '5000000',
        },
      },
      {
        name: 'custom default > built-in hard cap default (5_000_000)',
        overrides: {
          AGENT_DEFAULT_MAX_ORDER_SUBTOTAL: '5000001',
        },
      },
      {
        name: 'built-in default (2_000_000) > custom hard cap',
        overrides: {
          AGENT_HARD_MAX_ORDER_SUBTOTAL: '1999999',
        },
      },
    ])(
      'rejects AGENT_DEFAULT_MAX_ORDER_SUBTOTAL greater than AGENT_HARD_MAX_ORDER_SUBTOTAL ($name, BR-030)',
      ({ overrides }) => {
        expect(() =>
          validateEnv({
            ...baseEnv,
            ...overrides,
          }),
        ).toThrow('AGENT_DEFAULT_MAX_ORDER_SUBTOTAL must not exceed AGENT_HARD_MAX_ORDER_SUBTOTAL');
      },
    );

    it('validates .env.example out-of-the-box with all Phase 4 keys and expected defaults (NFR-021, ADR-017)', () => {
      const parsed = readEnvExampleMap();

      // Verify all 9 Phase 4 env vars are explicitly declared (uncommented) in .env.example per PRD §9
      expect(parsed.FRONTEND_BASE_URL).toBe('http://localhost:5173');
      expect(parsed.MCP_PUBLIC_URL).toBe('http://localhost:3001/mcp');
      expect(parsed.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE).toBe('60');
      expect(parsed.AGENT_DEFAULT_MAX_ORDERS_PER_DAY).toBe('3');
      expect(parsed.AGENT_HARD_MAX_ORDERS_PER_DAY).toBe('10');
      expect(parsed.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL).toBe('2000000');
      expect(parsed.AGENT_HARD_MAX_ORDER_SUBTOTAL).toBe('5000000');
      expect(parsed.MCP_PORT).toBe('3001');
      expect(parsed.MCP_GUEST_RATE_LIMIT_PER_MINUTE).toBe('30');

      const result = validateEnv(parsed);

      expect(result.FRONTEND_BASE_URL).toBe('http://localhost:5173');
      expect(result.MCP_PUBLIC_URL).toBe('http://localhost:3001/mcp');
      expect(result.AGENT_TOKEN_RATE_LIMIT_PER_MINUTE).toBe(60);
      expect(result.AGENT_DEFAULT_MAX_ORDERS_PER_DAY).toBe(3);
      expect(result.AGENT_HARD_MAX_ORDERS_PER_DAY).toBe(10);
      expect(result.AGENT_DEFAULT_MAX_ORDER_SUBTOTAL).toBe(2_000_000);
      expect(result.AGENT_HARD_MAX_ORDER_SUBTOTAL).toBe(5_000_000);
    });
  });
});
