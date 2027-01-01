import {
  mapApiErrorToMcpMessage,
  PlantShopApiClient,
  PlantShopApiError,
} from './plantshop-api.client';

function createFetchResponse(
  status: number,
  body: unknown,
  statusText = 'OK',
): globalThis.Response {
  const raw = typeof body === 'string' ? body : body === undefined ? '' : JSON.stringify(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: jest.fn().mockResolvedValue(raw),
  } as unknown as globalThis.Response;
}

describe('PlantShopApiClient & mapApiErrorToMcpMessage (T-407)', () => {
  const apiBaseUrl = 'http://localhost:3000/api/v1/';
  const frontendBaseUrl = 'http://localhost:5173/';
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    fetchSpy = jest.spyOn(global, 'fetch');
  });

  afterEach(() => {
    fetchSpy.mockRestore();
  });

  describe('request', () => {
    it('should forward Authorization header and X-MCP-Tool header to plantshop-api (FR-036)', async () => {
      fetchSpy.mockResolvedValue(
        createFetchResponse(200, { success: true, data: { items: ['monstera'] } }),
      );
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      const result = await client.request<{ items: string[] }>('GET', 'products', {
        authorization: 'Bearer ps_pat_123',
        mcpTool: 'search_plants',
      });

      expect(result).toEqual({ items: ['monstera'] });
      expect(fetchSpy).toHaveBeenCalledWith('http://localhost:3000/api/v1/products', {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-MCP-Tool': 'search_plants',
          Authorization: 'Bearer ps_pat_123',
        },
        body: undefined,
      });
    });

    it('should omit Authorization header when missing or whitespace-only and serialize JSON body', async () => {
      fetchSpy.mockResolvedValue(
        createFetchResponse(201, { success: true, data: { id: 'plan-1' } }),
      );
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      await client.request(
        'POST',
        '/shopping-plans',
        { authorization: '   ', mcpTool: 'create_shopping_plan' },
        { body: { title: 'Balcony' } },
      );

      expect(fetchSpy).toHaveBeenCalledWith('http://localhost:3000/api/v1/shopping-plans', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-MCP-Tool': 'create_shopping_plan',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ title: 'Balcony' }),
      });
    });

    it('should serialize query parameters and omit undefined values', async () => {
      fetchSpy.mockResolvedValue(createFetchResponse(200, { success: true, data: [] }));
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      await client.request(
        'GET',
        '/products',
        { mcpTool: 'search_plants' },
        {
          query: {
            search: 'monstera',
            isPetFriendly: true,
            page: 2,
            ignored: undefined,
          },
        },
      );

      expect(fetchSpy).toHaveBeenCalledWith(
        'http://localhost:3000/api/v1/products?search=monstera&isPetFriendly=true&page=2',
        expect.objectContaining({ method: 'GET' }),
      );
    });

    it('should preserve { data, meta } for paginated responses and unwrap data for non-paginated responses', async () => {
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);
      expect(client.getFrontendBaseUrl()).toBe('http://localhost:5173');

      const paginatedPayload = {
        statusCode: 200,
        message: 'Success',
        data: [{ id: 'p-1' }],
        meta: { page: 2, limit: 10, totalItems: 25, totalPages: 3 },
      };
      fetchSpy.mockResolvedValueOnce(createFetchResponse(200, paginatedPayload));
      const paginatedResult = await client.request<{
        data: Array<{ id: string }>;
        meta: Record<string, number>;
      }>('GET', '/products', { mcpTool: 'search_products' });
      expect(paginatedResult).toEqual({
        data: [{ id: 'p-1' }],
        meta: { page: 2, limit: 10, totalItems: 25, totalPages: 3 },
      });

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(200, {
          statusCode: 200,
          message: 'Success',
          data: { id: 'p-1' },
          meta: null,
        }),
      );
      const singleResult = await client.request<{ id: string }>('GET', '/products/p-1', {
        mcpTool: 'get_product_detail',
      });
      expect(singleResult).toEqual({ id: 'p-1' });

      fetchSpy.mockResolvedValueOnce(createFetchResponse(200, { rawKey: 'rawValue' }));
      const rawResult = await client.request<{ rawKey: string }>('GET', '/raw', {
        mcpTool: 'test_tool',
      });
      expect(rawResult).toEqual({ rawKey: 'rawValue' });

      fetchSpy.mockResolvedValueOnce(createFetchResponse(204, undefined));
      const emptyResult = await client.request<undefined>('DELETE', '/items/1', {
        mcpTool: 'test_tool',
      });
      expect(emptyResult).toBeUndefined();
    });

    it('should parse flat AllExceptionsFilter error format (errorCode, message, details) and map LLM guidance', async () => {
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(403, {
          statusCode: 403,
          errorCode: 'AGENT_SCOPE_DENIED',
          message: 'Agent token thiếu quyền scope "order"',
          details: { requiredScope: 'order' },
        }),
      );

      let caught: unknown;
      try {
        await client.request('POST', '/orders', {
          authorization: 'Bearer ps_pat_read',
          mcpTool: 'place_cod_order_from_plan',
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(PlantShopApiError);
      const apiErr = caught as PlantShopApiError;
      expect(apiErr.statusCode).toBe(403);
      expect(apiErr.errorCode).toBe('AGENT_SCOPE_DENIED');
      expect(apiErr.details).toEqual({ requiredScope: 'order' });
      expect(apiErr.guidance).toContain('required scope: "order"');
      expect(apiErr.guidance).toContain('preview_plan_checkout');
      expect(apiErr.guidance).toContain('http://localhost:5173/agent-hub');

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(403, {
          statusCode: 403,
          errorCode: 'AGENT_ORDER_AMOUNT_EXCEEDED',
          message: 'Vượt hạn mức 2.000.000đ',
          details: { subtotal: 2500000, maxOrderSubtotal: 2000000 },
        }),
      );
      let amountErr: unknown;
      try {
        await client.request('POST', '/orders', {
          authorization: 'Bearer ps_pat_order',
          mcpTool: 'place_cod_order_from_plan',
        });
      } catch (err) {
        amountErr = err;
      }
      expect(amountErr).toBeInstanceOf(PlantShopApiError);
      expect((amountErr as PlantShopApiError).errorCode).toBe('AGENT_ORDER_AMOUNT_EXCEEDED');
      expect((amountErr as PlantShopApiError).details).toEqual({
        subtotal: 2500000,
        maxOrderSubtotal: 2000000,
      });
      expect((amountErr as PlantShopApiError).guidance).toContain('preview_plan_checkout');

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(429, {
          statusCode: 429,
          errorCode: 'AGENT_DAILY_ORDER_LIMIT_EXCEEDED',
          message: 'Đã đạt giới hạn 3 đơn/ngày',
          details: { maxOrdersPerDay: 3, todayOrdersCount: 3 },
        }),
      );
      let dailyErr: unknown;
      try {
        await client.request('POST', '/orders', {
          authorization: 'Bearer ps_pat_order',
          mcpTool: 'place_cod_order_from_plan',
        });
      } catch (err) {
        dailyErr = err;
      }
      expect(dailyErr).toBeInstanceOf(PlantShopApiError);
      expect((dailyErr as PlantShopApiError).errorCode).toBe('AGENT_DAILY_ORDER_LIMIT_EXCEEDED');
      expect((dailyErr as PlantShopApiError).guidance).toContain('preview_plan_checkout');

      const validationDetails = [{ field: 'title', message: 'title should not be empty' }];
      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(400, {
          statusCode: 400,
          errorCode: 'VALIDATION_ERROR',
          message: 'Dữ liệu đầu vào không hợp lệ',
          details: validationDetails,
        }),
      );
      await expect(
        client.request('POST', '/shopping-plans', {
          authorization: 'Bearer ps_pat_plan',
          mcpTool: 'create_shopping_plan',
        }),
      ).rejects.toMatchObject({
        errorCode: 'VALIDATION_ERROR',
        details: validationDetails,
        guidance: '[VALIDATION_ERROR] Dữ liệu đầu vào không hợp lệ',
      });
    });

    it('should also support legacy nested error format on non-2xx or success: false', async () => {
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(403, {
          success: false,
          error: {
            code: 'AGENT_SCOPE_DENIED',
            message: 'Missing order scope',
            details: { requiredScope: 'order' },
          },
        }),
      );

      let caught: unknown;
      try {
        await client.request('POST', '/orders', {
          authorization: 'Bearer ps_pat_read',
          mcpTool: 'place_cod_order',
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(PlantShopApiError);
      const apiErr = caught as PlantShopApiError;
      expect(apiErr.statusCode).toBe(403);
      expect(apiErr.errorCode).toBe('AGENT_SCOPE_DENIED');
      expect(apiErr.details).toEqual({ requiredScope: 'order' });
      expect(apiErr.guidance).toContain('required scope: "order"');
    });

    it('should normalize array/string error messages and non-JSON error responses', async () => {
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(400, {
          success: false,
          error: {
            code: 'VALIDATION_ERROR',
            message: ['field1 invalid', 'field2 required'],
          },
        }),
      );
      await expect(
        client.request('POST', '/orders', { mcpTool: 'place_cod_order' }),
      ).rejects.toThrow('[VALIDATION_ERROR] field1 invalid; field2 required');

      fetchSpy.mockResolvedValueOnce(createFetchResponse(502, 'Bad Gateway HTML', 'Bad Gateway'));
      await expect(
        client.request('GET', '/products', { mcpTool: 'search_plants' }),
      ).rejects.toThrow('[HTTP_502] Bad Gateway');
    });

    it('should throw 503 API_UNREACHABLE PlantShopApiError when fetch rejects', async () => {
      fetchSpy.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      await expect(
        client.request('GET', '/products', { mcpTool: 'search_plants' }),
      ).rejects.toMatchObject({
        name: 'PlantShopApiError',
        statusCode: 503,
        errorCode: 'API_UNREACHABLE',
        guidance: '[API_UNREACHABLE] ECONNREFUSED',
      });
    });

    it('should fallback to "Unable to reach PlantShop API" when fetch rejects with a non-Error value', async () => {
      fetchSpy.mockRejectedValueOnce('socket hang up');
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      await expect(
        client.request('GET', '/products', { mcpTool: 'search_plants' }),
      ).rejects.toMatchObject({
        name: 'PlantShopApiError',
        statusCode: 503,
        errorCode: 'API_UNREACHABLE',
        guidance: '[API_UNREACHABLE] Unable to reach PlantShop API',
      });
    });

    it('should normalize empty array error.message, top-level message, string error, and blank statusText fallback', async () => {
      const client = new PlantShopApiClient(apiBaseUrl, frontendBaseUrl);

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(
          400,
          { success: false, error: { code: 'BAD_REQ', message: [] } },
          'Bad Request',
        ),
      );
      await expect(
        client.request('POST', '/orders', { mcpTool: 'place_cod_order' }),
      ).rejects.toThrow('[BAD_REQ] Bad Request');

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(400, { message: 'Top-level msg' }, 'Bad Request'),
      );
      await expect(
        client.request('POST', '/orders', { mcpTool: 'place_cod_order' }),
      ).rejects.toThrow('[HTTP_400] Top-level msg');

      fetchSpy.mockResolvedValueOnce(
        createFetchResponse(400, { error: 'String error msg' }, 'Bad Request'),
      );
      await expect(
        client.request('POST', '/orders', { mcpTool: 'place_cod_order' }),
      ).rejects.toThrow('[HTTP_400] String error msg');

      fetchSpy.mockResolvedValueOnce(createFetchResponse(504, 'non-json', ''));
      await expect(
        client.request('GET', '/products', { mcpTool: 'search_plants' }),
      ).rejects.toThrow('[HTTP_504] Request failed with status 504');
    });
  });

  describe('mapApiErrorToMcpMessage', () => {
    it.each([
      [401, undefined],
      [401, 'UNAUTHORIZED'],
      [401, 'INVALID_AGENT_TOKEN'],
    ])(
      'should guide user to FRONTEND_BASE_URL/agent-hub on %s %s (FR-036)',
      (statusCode, errorCode) => {
        const msg = mapApiErrorToMcpMessage(
          statusCode,
          errorCode,
          'Unauthorized',
          'http://localhost:5173/',
        );

        expect(msg).toContain('http://localhost:5173/agent-hub');
        expect(msg).toContain('ps_pat_...');
      },
    );

    it('should suggest preview_plan_checkout and handoffUrl on AGENT_SCOPE_DENIED without details', () => {
      const msg = mapApiErrorToMcpMessage(
        403,
        'AGENT_SCOPE_DENIED',
        'Forbidden',
        'http://localhost:5173',
      );

      expect(msg).toContain('AGENT_SCOPE_DENIED');
      expect(msg).toContain('preview_plan_checkout');
      expect(msg).toContain('http://localhost:5173/agent-hub');
    });

    it('should guide user to verify email on EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER', () => {
      const msg = mapApiErrorToMcpMessage(
        403,
        'EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER',
        'Email not verified',
        'http://localhost:5173',
      );

      expect(msg).toContain('EMAIL_NOT_VERIFIED_FOR_AGENT_ORDER');
      expect(msg).toContain('http://localhost:5173/agent-hub');
    });

    it.each([
      'AGENT_PAYMENT_METHOD_NOT_ALLOWED',
      'AGENT_POINTS_NOT_ALLOWED',
      'AGENT_ORDER_AMOUNT_EXCEEDED',
      'AGENT_DAILY_ORDER_LIMIT_EXCEEDED',
      'AGENT_ORDER_CANCEL_FORBIDDEN',
    ])('should suggest preview_plan_checkout and handoffUrl on %s (FR-036)', (errorCode) => {
      const msg = mapApiErrorToMcpMessage(403, errorCode, 'Blocked', 'http://localhost:5173');

      expect(msg).toContain(errorCode);
      expect(msg).toContain('preview_plan_checkout');
      expect(msg).toContain('handoffUrl');
    });

    it('should guide LLM to pause on 429 TOO_MANY_REQUESTS (NFR-016)', () => {
      const msg = mapApiErrorToMcpMessage(
        429,
        'TOO_MANY_REQUESTS',
        'Too many requests',
        'http://localhost:5173',
      );

      expect(msg).toContain('TOO_MANY_REQUESTS');
      expect(msg).toContain('Pause and do not retry in a tight loop');
    });

    it('should handle generic 403 FORBIDDEN and 404/409/5xx errors', () => {
      const forbiddenMsg = mapApiErrorToMcpMessage(
        403,
        'FORBIDDEN',
        'Denied',
        'http://localhost:5173',
      );
      expect(forbiddenMsg).toContain('Permission denied [FORBIDDEN]');
      expect(forbiddenMsg).toContain('http://localhost:5173/agent-hub');

      expect(
        mapApiErrorToMcpMessage(404, 'PRODUCT_NOT_FOUND', 'Not found', 'http://localhost:5173'),
      ).toBe('[PRODUCT_NOT_FOUND] Not found');

      expect(
        mapApiErrorToMcpMessage(409, 'OUT_OF_STOCK', 'Out of stock', 'http://localhost:5173'),
      ).toBe('[OUT_OF_STOCK] Out of stock');

      expect(
        mapApiErrorToMcpMessage(500, undefined, 'Internal error', 'http://localhost:5173'),
      ).toBe('[HTTP_500] Internal error');
    });

    it('should handle 403 without errorCode and 429 without errorCode', () => {
      const forbiddenMsg = mapApiErrorToMcpMessage(
        403,
        undefined,
        'Access denied',
        'http://localhost:5173',
      );
      expect(forbiddenMsg).toContain('Permission denied [FORBIDDEN]: Access denied');
      expect(forbiddenMsg).toContain('http://localhost:5173/agent-hub');

      const rateLimitMsg = mapApiErrorToMcpMessage(
        429,
        undefined,
        'Slow down',
        'http://localhost:5173',
      );
      expect(rateLimitMsg).toContain('Rate limit exceeded [TOO_MANY_REQUESTS]: Slow down');
      expect(rateLimitMsg).toContain('Pause and do not retry in a tight loop');
    });
  });
});
