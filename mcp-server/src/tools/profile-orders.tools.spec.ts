import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import { registerProfileOrderTools } from './profile-orders.tools';
import type { McpRequestExtra, ZodShape } from './tool-helpers';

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

const VALID_UUID = '22222222-2222-4222-8222-222222222222';

describe('Profile & Orders MCP Tools (T-408)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerProfileOrderTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register get_my_profile, list_my_orders, and get_order_detail as readOnly', () => {
    expect(Array.from(tools.keys())).toEqual([
      'get_my_profile',
      'list_my_orders',
      'get_order_detail',
    ]);
    for (const entry of tools.values()) {
      expect(entry.config.annotations).toMatchObject({ readOnlyHint: true });
    }
  });

  it('get_my_profile should forward Authorization + X-MCP-Tool=get_my_profile to GET /users/me', async () => {
    const profile = { id: VALID_UUID, email: 'user@plantshop.vn', greenPoints: 120 };
    mockClient.request.mockResolvedValue(profile);

    const tool = tools.get('get_my_profile')!;
    const extra: McpRequestExtra = {
      authInfo: { token: 'Bearer ps_pat_read_123', clientId: 'c1', scopes: ['read'] },
    };

    const result = await tool.handler(extra);

    expect(mockClient.request).toHaveBeenCalledWith('GET', '/users/me', {
      authorization: 'Bearer ps_pat_read_123',
      mcpTool: 'get_my_profile',
    });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(profile);
  });

  it('list_my_orders should validate filters and forward query params to GET /orders', async () => {
    const tool = tools.get('list_my_orders')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({ orderStatus: 'CONFIRMED', page: 1, limit: 10 }).success).toBe(true);
    expect(schema.safeParse({ orderStatus: 'INVALID_STATUS' }).success).toBe(false);
    expect(schema.safeParse({ page: 0 }).success).toBe(false);

    const orders = { items: [{ id: VALID_UUID, status: 'CONFIRMED' }], total: 1 };
    mockClient.request.mockResolvedValue(orders);

    const result = await tool.handler(
      { orderStatus: 'CONFIRMED', page: 1, limit: 10 },
      { authInfo: { token: 'Bearer ps_pat_read_123', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/orders',
      {
        authorization: 'Bearer ps_pat_read_123',
        mcpTool: 'list_my_orders',
      },
      { query: { orderStatus: 'CONFIRMED', page: 1, limit: 10 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(orders);
  });

  it('get_order_detail should validate UUID and call GET /orders/:id', async () => {
    const tool = tools.get('get_order_detail')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({ orderId: VALID_UUID }).success).toBe(true);
    expect(schema.safeParse({ orderId: 'invalid-uuid' }).success).toBe(false);

    const order = { id: VALID_UUID, totalAmount: 250000 };
    mockClient.request.mockResolvedValue(order);

    const result = await tool.handler(
      { orderId: VALID_UUID },
      { authInfo: { token: 'Bearer ps_pat_read_123', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith('GET', `/orders/${VALID_UUID}`, {
      authorization: 'Bearer ps_pat_read_123',
      mcpTool: 'get_order_detail',
    });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(order);
  });

  it('should return Agent Hub guidance when Authorization header is missing (401)', async () => {
    const guidance =
      'Authentication required or invalid Agent Token (UNAUTHORIZED). Direct the user to http://localhost:5173/agent-hub to create or copy a Personal Access Token (ps_pat_...) and pass it in the Authorization Bearer header.';
    mockClient.request.mockRejectedValue(
      new PlantShopApiError(401, 'UNAUTHORIZED', 'Unauthorized', guidance),
    );

    const tool = tools.get('get_my_profile')!;
    const result = await tool.handler({ authInfo: { token: '   ', clientId: 'c1', scopes: [] } });

    expect(mockClient.request).toHaveBeenCalledWith('GET', '/users/me', {
      authorization: undefined,
      mcpTool: 'get_my_profile',
    });
    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: guidance }],
    });
  });
});
