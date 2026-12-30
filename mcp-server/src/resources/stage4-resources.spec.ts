import type { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ReadResourceResult } from '@modelcontextprotocol/sdk/types.js';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import type { McpRequestExtra } from '../tools/tool-helpers';
import { registerStage4Resources } from './stage4-resources';

interface RegisteredResourceEntry {
  uriOrTemplate: string | ResourceTemplate;
  config: {
    title?: string;
    description?: string;
    mimeType?: string;
  };
  handler: (...args: unknown[]) => Promise<ReadResourceResult>;
}

function createMockServer() {
  const resources = new Map<string, RegisteredResourceEntry>();
  const server = {
    registerResource: jest.fn(
      (
        name: string,
        uriOrTemplate: string | ResourceTemplate,
        config: RegisteredResourceEntry['config'],
        handler: RegisteredResourceEntry['handler'],
      ) => {
        resources.set(name, { uriOrTemplate, config, handler });
      },
    ),
  } as unknown as McpServer;

  return { server, resources };
}

describe('Stage 4.3 & 4.4 MCP Resources (T-408, T-411)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let resources: Map<string, RegisteredResourceEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    resources = mock.resources;
    registerStage4Resources(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register all 4 Stage 4 resources with application/json mimeType', () => {
    expect(Array.from(resources.keys())).toEqual([
      'categories',
      'me-summary',
      'shopping-plan-detail',
      'care-due',
    ]);
    expect(resources.get('categories')?.uriOrTemplate).toBe('plantshop://categories');
    expect(resources.get('me-summary')?.uriOrTemplate).toBe('plantshop://me/summary');
    expect(resources.get('shopping-plan-detail')?.config.mimeType).toBe('application/json');
    expect(resources.get('care-due')?.uriOrTemplate).toBe('plantshop://care/due');
    expect(resources.get('care-due')?.config.mimeType).toBe('application/json');
  });

  it('plantshop://categories should fetch GET /categories and return JSON', async () => {
    const categories = [{ id: 'cat-1', name: 'Succulents' }];
    mockClient.request.mockResolvedValue(categories);

    const entry = resources.get('categories')!;
    const result = await entry.handler(new URL('plantshop://categories'), {});

    expect(mockClient.request).toHaveBeenCalledWith('GET', '/categories', {
      authorization: undefined,
      mcpTool: 'resource:categories',
    });
    expect(result.contents).toHaveLength(1);
    expect(result.contents[0]).toMatchObject({
      uri: 'plantshop://categories',
      mimeType: 'application/json',
    });
    expect(JSON.parse((result.contents[0] as { text: string }).text)).toEqual(categories);
  });

  it('plantshop://me/summary should fetch profile, orders, and notifications with Bearer token', async () => {
    const profile = { id: 'u-1', greenPoints: 50 };
    const recentOrders = { items: [{ id: 'o-1' }] };
    const notifications = { items: [{ id: 'n-1' }] };

    mockClient.request
      .mockResolvedValueOnce(profile)
      .mockResolvedValueOnce(recentOrders)
      .mockResolvedValueOnce(notifications);

    const entry = resources.get('me-summary')!;
    const extra: McpRequestExtra = {
      authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] },
    };
    const result = await entry.handler(new URL('plantshop://me/summary'), extra);

    const expectedContext = {
      authorization: 'Bearer ps_pat_read',
      mcpTool: 'resource:me-summary',
    };
    expect(mockClient.request).toHaveBeenNthCalledWith(1, 'GET', '/users/me', expectedContext);
    expect(mockClient.request).toHaveBeenNthCalledWith(2, 'GET', '/orders', expectedContext, {
      query: { page: 1, limit: 5 },
    });
    expect(mockClient.request).toHaveBeenNthCalledWith(
      3,
      'GET',
      '/notifications',
      expectedContext,
      { query: { page: 1, limit: 10 } },
    );
    expect(JSON.parse((result.contents[0] as { text: string }).text)).toEqual({
      profile,
      recentOrders,
      notifications,
    });
  });

  it('plantshop://plans/{planId} should fetch shopping plan detail for the given planId (string or array)', async () => {
    const planId = '66666666-6666-4666-8666-666666666666';
    const planDetail = { id: planId, title: 'Living Room' };
    mockClient.request.mockResolvedValue(planDetail);

    const entry = resources.get('shopping-plan-detail')!;
    const extra: McpRequestExtra = {
      authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] },
    };

    const result = await entry.handler(new URL(`plantshop://plans/${planId}`), { planId }, extra);

    expect(mockClient.request).toHaveBeenCalledWith('GET', `/shopping-plans/${planId}`, {
      authorization: 'Bearer ps_pat_read',
      mcpTool: 'resource:shopping-plan-detail',
    });
    expect(JSON.parse((result.contents[0] as { text: string }).text)).toEqual(planDetail);

    await entry.handler(new URL(`plantshop://plans/${planId}`), { planId: [planId] }, extra);
    expect(mockClient.request).toHaveBeenLastCalledWith('GET', `/shopping-plans/${planId}`, {
      authorization: 'Bearer ps_pat_read',
      mcpTool: 'resource:shopping-plan-detail',
    });
  });

  it('should propagate PlantShopApiError with Agent Hub guidance when unauthorized', async () => {
    mockClient.request.mockRejectedValue(
      new PlantShopApiError(
        401,
        'UNAUTHORIZED',
        'Unauthorized',
        'Direct the user to http://localhost:5173/agent-hub',
      ),
    );

    const entry = resources.get('me-summary')!;
    await expect(entry.handler(new URL('plantshop://me/summary'), {})).rejects.toThrow(
      'http://localhost:5173/agent-hub',
    );
  });

  it('plantshop://care/due should fetch GET /care-plans/due with Bearer token (T-411)', async () => {
    const dueTasks = { items: [{ id: 'cp-1', nickname: 'Peace Lily', overdueDays: 1 }], total: 1 };
    mockClient.request.mockResolvedValue(dueTasks);

    const entry = resources.get('care-due')!;
    const extra: McpRequestExtra = {
      authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] },
    };
    const result = await entry.handler(new URL('plantshop://care/due'), extra);

    expect(mockClient.request).toHaveBeenCalledWith('GET', '/care-plans/due', {
      authorization: 'Bearer ps_pat_read',
      mcpTool: 'resource:care-due',
    });
    expect(result.contents).toHaveLength(1);
    expect(result.contents[0]).toMatchObject({
      uri: 'plantshop://care/due',
      mimeType: 'application/json',
    });
    expect(JSON.parse((result.contents[0] as { text: string }).text)).toEqual(dueTasks);
  });
});
