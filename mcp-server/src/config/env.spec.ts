import { loadMcpEnv } from './env';

describe('loadMcpEnv (T-407)', () => {
  it('should return default values when env vars are omitted', () => {
    const config = loadMcpEnv({});

    expect(config).toEqual({
      apiBaseUrl: 'http://localhost:3000/api/v1',
      frontendBaseUrl: 'http://localhost:5173',
      mcpPort: 3001,
      guestRateLimitPerMinute: 30,
    });
  });

  it('should fallback to defaults when env vars are blank whitespace', () => {
    const config = loadMcpEnv({
      API_BASE_URL: '   ',
      FRONTEND_BASE_URL: '  ',
      MCP_PORT: ' ',
      MCP_GUEST_RATE_LIMIT_PER_MINUTE: '',
    });

    expect(config).toEqual({
      apiBaseUrl: 'http://localhost:3000/api/v1',
      frontendBaseUrl: 'http://localhost:5173',
      mcpPort: 3001,
      guestRateLimitPerMinute: 30,
    });
  });

  it('should strip trailing slashes and whitespace from API_BASE_URL and FRONTEND_BASE_URL', () => {
    const config = loadMcpEnv({
      API_BASE_URL: '  https://api.plantshop.vn/api/v1///  ',
      FRONTEND_BASE_URL: 'https://plantshop.vn/',
    });

    expect(config.apiBaseUrl).toBe('https://api.plantshop.vn/api/v1');
    expect(config.frontendBaseUrl).toBe('https://plantshop.vn');
  });

  it('should parse valid MCP_PORT and MCP_GUEST_RATE_LIMIT_PER_MINUTE from env', () => {
    const config = loadMcpEnv({
      MCP_PORT: '65535',
      MCP_GUEST_RATE_LIMIT_PER_MINUTE: '45',
    });

    expect(config.mcpPort).toBe(65535);
    expect(config.guestRateLimitPerMinute).toBe(45);
  });

  it.each([
    ['API_BASE_URL', 'not-a-url', 'must be a valid HTTP/HTTPS URL'],
    ['API_BASE_URL', 'ftp://localhost:3000', 'must use http or https protocol'],
    ['FRONTEND_BASE_URL', 'ws://localhost:5173', 'must use http or https protocol'],
  ])('should throw on invalid %s (%s)', (varName, value, expectedMessage) => {
    expect(() => loadMcpEnv({ [varName]: value })).toThrow(expectedMessage);
  });

  it.each([
    ['MCP_PORT', '0'],
    ['MCP_PORT', '-1'],
    ['MCP_PORT', '65536'],
    ['MCP_PORT', '3.14'],
    ['MCP_PORT', 'abc'],
    ['MCP_GUEST_RATE_LIMIT_PER_MINUTE', '0'],
    ['MCP_GUEST_RATE_LIMIT_PER_MINUTE', '-10'],
    ['MCP_GUEST_RATE_LIMIT_PER_MINUTE', '12.5'],
    ['MCP_GUEST_RATE_LIMIT_PER_MINUTE', 'invalid'],
  ])('should throw on invalid numeric env %s=%s', (varName, value) => {
    expect(() => loadMcpEnv({ [varName]: value })).toThrow(`Invalid ${varName}`);
  });
});
