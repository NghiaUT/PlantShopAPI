import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import { registerCatalogTools } from './catalog.tools';
import type { ZodShape } from './tool-helpers';

interface RegisteredToolEntry {
  config: {
    title?: string;
    description?: string;
    inputSchema?: ZodShape;
    annotations?: Record<string, unknown>;
  };
  handler: (...args: unknown[]) => Promise<CallToolResult>;
}

function createMockServer() {
  const tools = new Map<string, RegisteredToolEntry>();
  const server = {
    registerTool: jest.fn(
      (
        name: string,
        config: RegisteredToolEntry['config'],
        handler: RegisteredToolEntry['handler'],
      ) => {
        tools.set(name, { config, handler });
      },
    ),
  } as unknown as McpServer;

  return { server, tools };
}

const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('Catalog MCP Tools (T-408)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerCatalogTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register all 4 catalog tools with readOnlyHint=true', () => {
    expect(Array.from(tools.keys())).toEqual([
      'list_categories',
      'search_products',
      'get_product_detail',
      'recommend_plants',
    ]);

    for (const entry of tools.values()) {
      expect(entry.config.annotations).toMatchObject({ readOnlyHint: true });
    }
  });

  it('list_categories should call GET /categories with X-MCP-Tool=list_categories', async () => {
    const categories = [{ id: VALID_UUID, name: 'Indoor Plants' }];
    mockClient.request.mockResolvedValue(categories);

    const tool = tools.get('list_categories')!;
    const result = await tool.handler({});

    expect(mockClient.request).toHaveBeenCalledWith('GET', '/categories', {
      authorization: undefined,
      mcpTool: 'list_categories',
    });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(categories);
  });

  it('search_products should validate zod filters and forward query params to GET /products', async () => {
    const tool = tools.get('search_products')!;
    const schema = z.object(tool.config.inputSchema!);

    const validArgs = {
      q: 'monstera',
      categoryId: VALID_UUID,
      productType: 'PLANT' as const,
      minPrice: 50000,
      maxPrice: 500000,
      lightRequirement: 'MEDIUM_LIGHT' as const,
      careLevel: 'EASY' as const,
      isPetFriendly: false,
      sort: 'price_asc' as const,
      page: 1,
      limit: 12,
    };
    expect(schema.safeParse(validArgs).success).toBe(true);
    expect(schema.safeParse({ minPrice: 500 }).success).toBe(false);
    expect(schema.safeParse({ limit: 51 }).success).toBe(false);
    expect(schema.safeParse({ categoryId: 'not-a-uuid' }).success).toBe(false);

    const responsePayload = { items: [{ id: VALID_UUID, name: 'Monstera' }], total: 1 };
    mockClient.request.mockResolvedValue(responsePayload);

    const result = await tool.handler(validArgs, {
      authInfo: { token: 'Bearer ps_pat_guest_or_user', clientId: 'c1', scopes: [] },
    });

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/products',
      {
        authorization: 'Bearer ps_pat_guest_or_user',
        mcpTool: 'search_products',
      },
      { query: validArgs },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(responsePayload);
  });

  it('get_product_detail should validate UUID and call GET /products/:id', async () => {
    const tool = tools.get('get_product_detail')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({ productId: VALID_UUID }).success).toBe(true);
    expect(schema.safeParse({ productId: 'bad-id' }).success).toBe(false);

    const detail = { id: VALID_UUID, name: 'Snake Plant', stock: 10 };
    mockClient.request.mockResolvedValue(detail);

    const result = await tool.handler({ productId: VALID_UUID }, {});

    expect(mockClient.request).toHaveBeenCalledWith('GET', `/products/${VALID_UUID}`, {
      authorization: undefined,
      mcpTool: 'get_product_detail',
    });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(detail);
  });

  it('recommend_plants should validate zod input and call POST /products/recommend', async () => {
    const tool = tools.get('recommend_plants')!;
    const schema = z.object(tool.config.inputSchema!);

    const validInput = {
      lightRequirement: 'LOW_LIGHT' as const,
      hasPets: true,
      wateringIntervalDays: 7,
    };
    expect(schema.safeParse(validInput).success).toBe(true);
    expect(
      schema.safeParse({
        lightRequirement: 'LOW_LIGHT',
        hasPets: true,
        wateringIntervalDays: 31,
      }).success,
    ).toBe(false);

    const recommendations = [{ id: VALID_UUID, name: 'ZZ Plant', score: 92 }];
    mockClient.request.mockResolvedValue(recommendations);

    const result = await tool.handler(validInput, {});

    expect(mockClient.request).toHaveBeenCalledWith(
      'POST',
      '/products/recommend',
      {
        authorization: undefined,
        mcpTool: 'recommend_plants',
      },
      { body: validInput },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(recommendations);
  });

  it('should map PlantShopApiError and unexpected errors into isError=true tool results', async () => {
    const guidance =
      'Rate limit exceeded [TOO_MANY_REQUESTS]: Slow down. Pause and do not retry in a tight loop.';
    mockClient.request.mockRejectedValueOnce(
      new PlantShopApiError(429, 'TOO_MANY_REQUESTS', 'Slow down', guidance),
    );

    const listTool = tools.get('list_categories')!;
    const apiErrResult = await listTool.handler({});
    expect(apiErrResult).toEqual({
      isError: true,
      content: [{ type: 'text', text: guidance }],
    });

    mockClient.request.mockRejectedValueOnce('unknown failure');
    const unknownErrResult = await listTool.handler({});
    expect(unknownErrResult).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'Unexpected MCP tool error' }],
    });
  });

  it('should format standard Error instances into isError=true tool results with error.message', async () => {
    mockClient.request.mockRejectedValueOnce(new Error('JSON parse failed'));

    const listTool = tools.get('list_categories')!;
    const result = await listTool.handler({});

    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'JSON parse failed' }],
    });
  });

  it('search_products zod schema should reject q > 200 chars, maxPrice > 50M, non-integer minPrice, page < 1, and invalid enums', () => {
    const schema = z.object(tools.get('search_products')!.config.inputSchema!);

    expect(schema.safeParse({ q: 'a'.repeat(201) }).success).toBe(false);
    expect(schema.safeParse({ maxPrice: 50_000_001 }).success).toBe(false);
    expect(schema.safeParse({ minPrice: 1500.5 }).success).toBe(false);
    expect(schema.safeParse({ page: 0 }).success).toBe(false);
    expect(schema.safeParse({ productType: 'SOIL_FERTILIZER' }).success).toBe(true);
    expect(schema.safeParse({ productType: 'FERTILIZER' }).success).toBe(false);
    expect(schema.safeParse({ lightRequirement: 'DIRECT_SUN' }).success).toBe(false);
    expect(schema.safeParse({ careLevel: 'EXPERT' }).success).toBe(false);
    expect(schema.safeParse({ sort: 'popular' }).success).toBe(false);
  });

  it('recommend_plants zod schema should reject wateringIntervalDays < 1 and non-integer values', () => {
    const schema = z.object(tools.get('recommend_plants')!.config.inputSchema!);

    expect(
      schema.safeParse({
        lightRequirement: 'LOW_LIGHT',
        hasPets: true,
        wateringIntervalDays: 0,
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        lightRequirement: 'LOW_LIGHT',
        hasPets: true,
        wateringIntervalDays: 3.5,
      }).success,
    ).toBe(false);
  });
});
