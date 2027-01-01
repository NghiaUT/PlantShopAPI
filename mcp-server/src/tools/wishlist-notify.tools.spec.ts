import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import type { ZodShape } from './tool-helpers';
import { registerWishlistNotifyTools } from './wishlist-notify.tools';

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

const VALID_UUID = '33333333-3333-4333-8333-333333333333';

describe('Wishlist & Notifications MCP Tools (T-408)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerWishlistNotifyTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register list_wishlist, manage_wishlist, and list_notifications with expected annotations', () => {
    expect(Array.from(tools.keys())).toEqual([
      'list_wishlist',
      'manage_wishlist',
      'list_notifications',
    ]);
    expect(tools.get('list_wishlist')?.config.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.get('manage_wishlist')?.config.annotations).toMatchObject({
      readOnlyHint: false,
      idempotentHint: true,
    });
    expect(tools.get('list_notifications')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
  });

  it('list_wishlist should validate pagination and call GET /wishlists', async () => {
    const tool = tools.get('list_wishlist')!;
    const schema = z.object(tool.config.inputSchema!);
    expect(schema.safeParse({ page: 1, limit: 20 }).success).toBe(true);
    expect(schema.safeParse({ limit: 0 }).success).toBe(false);

    const payload = { items: [{ productId: VALID_UUID }], total: 1 };
    mockClient.request.mockResolvedValue(payload);

    const result = await tool.handler(
      { page: 1, limit: 20 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/wishlists',
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'list_wishlist',
      },
      { query: { page: 1, limit: 20 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(payload);
  });

  it('manage_wishlist with action=add should validate input and call POST /wishlists/:productId', async () => {
    const tool = tools.get('manage_wishlist')!;
    const schema = z.object(tool.config.inputSchema!);
    expect(schema.safeParse({ action: 'add', productId: VALID_UUID }).success).toBe(true);
    expect(schema.safeParse({ action: 'toggle', productId: VALID_UUID }).success).toBe(false);
    expect(schema.safeParse({ action: 'add', productId: 'bad' }).success).toBe(false);

    mockClient.request.mockResolvedValue({ added: true });

    const result = await tool.handler(
      { action: 'add', productId: VALID_UUID },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith('POST', `/wishlists/${VALID_UUID}`, {
      authorization: 'Bearer ps_pat_plan',
      mcpTool: 'manage_wishlist',
    });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({ added: true });
  });

  it('manage_wishlist with action=remove should call DELETE /wishlists/:productId', async () => {
    const tool = tools.get('manage_wishlist')!;
    mockClient.request.mockResolvedValue({ removed: true });

    const result = await tool.handler(
      { action: 'remove', productId: VALID_UUID },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith('DELETE', `/wishlists/${VALID_UUID}`, {
      authorization: 'Bearer ps_pat_plan',
      mcpTool: 'manage_wishlist',
    });
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual({ removed: true });
  });

  it('manage_wishlist should return scope guidance when PAT lacks plan scope (403 AGENT_SCOPE_DENIED)', async () => {
    const guidance =
      'Agent token lacks permission (required scope: "plan") [AGENT_SCOPE_DENIED]. Ask the user to create a new PAT with the required scope at http://localhost:5173/agent-hub, or use preview_plan_checkout to generate a handoffUrl for manual Web checkout.';
    mockClient.request.mockRejectedValue(
      new PlantShopApiError(403, 'AGENT_SCOPE_DENIED', 'Forbidden', guidance, {
        requiredScope: 'plan',
      }),
    );

    const tool = tools.get('manage_wishlist')!;
    const result = await tool.handler(
      { action: 'add', productId: VALID_UUID },
      { authInfo: { token: 'Bearer ps_pat_read_only', clientId: 'c1', scopes: ['read'] } },
    );

    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: guidance }],
    });
  });

  it('list_notifications should validate pagination and call GET /notifications', async () => {
    const tool = tools.get('list_notifications')!;
    const schema = z.object(tool.config.inputSchema!);
    expect(schema.safeParse({ page: 2, limit: 15 }).success).toBe(true);
    expect(schema.safeParse({ limit: 100 }).success).toBe(false);

    const payload = { items: [{ id: VALID_UUID, type: 'RESTOCK_ALERT' }], total: 1 };
    mockClient.request.mockResolvedValue(payload);

    const result = await tool.handler(
      { page: 2, limit: 15 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/notifications',
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'list_notifications',
      },
      { query: { page: 2, limit: 15 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(payload);
  });
});
