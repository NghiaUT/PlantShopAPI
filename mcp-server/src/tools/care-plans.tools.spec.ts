import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import { registerCarePlanTools } from './care-plans.tools';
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

const CARE_PLAN_ID = '11111111-1111-4111-8111-111111111111';
const ORDER_ITEM_ID = '22222222-2222-4222-8222-222222222222';
const PRODUCT_ID = '33333333-3333-4333-8333-333333333333';

describe('Care Plans MCP Tools (T-411)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerCarePlanTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register all 5 care plan tools with expected readOnlyHint annotations', () => {
    expect(Array.from(tools.keys())).toEqual([
      'list_care_plans',
      'get_due_care_tasks',
      'create_care_plan',
      'update_care_plan',
      'log_care_action',
    ]);
    expect(tools.get('list_care_plans')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(tools.get('get_due_care_tasks')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(tools.get('create_care_plan')?.config.annotations).toMatchObject({
      readOnlyHint: false,
    });
    expect(tools.get('update_care_plan')?.config.annotations).toMatchObject({
      readOnlyHint: false,
    });
    expect(tools.get('log_care_action')?.config.annotations).toMatchObject({
      readOnlyHint: false,
    });
  });

  it('list_care_plans should validate isActive/pagination and call GET /care-plans', async () => {
    const tool = tools.get('list_care_plans')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ isActive: true, page: 1, limit: 20 }).success).toBe(true);
    expect(schema.safeParse({ page: 0 }).success).toBe(false);
    expect(schema.safeParse({ limit: 51 }).success).toBe(false);
    expect(schema.safeParse({ isActive: 'true' }).success).toBe(false);

    const payload = { items: [{ id: CARE_PLAN_ID, nickname: 'Monstera' }], total: 1 };
    mockClient.request.mockResolvedValue(payload);

    const result = await tool.handler(
      { isActive: true, page: 1, limit: 10 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/care-plans',
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'list_care_plans',
      },
      { query: { isActive: true, page: 1, limit: 10 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(payload);
  });

  it('get_due_care_tasks should validate pagination and call GET /care-plans/due', async () => {
    const tool = tools.get('get_due_care_tasks')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ page: 2, limit: 50 }).success).toBe(true);
    expect(schema.safeParse({ page: 0 }).success).toBe(false);
    expect(schema.safeParse({ limit: 0 }).success).toBe(false);
    expect(schema.safeParse({ limit: 51 }).success).toBe(false);

    const payload = { items: [{ id: CARE_PLAN_ID, isDue: true, overdueDays: 2 }], total: 1 };
    mockClient.request.mockResolvedValue(payload);

    const result = await tool.handler(
      { page: 1, limit: 10 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/care-plans/due',
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'get_due_care_tasks',
      },
      { query: { page: 1, limit: 10 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(payload);
  });

  it('create_care_plan should enforce orderItemId XOR productId, validate schema, and call POST /care-plans', async () => {
    const tool = tools.get('create_care_plan')!;
    const schema = z.object(tool.config.inputSchema!);

    const validOrderItemBody = {
      orderItemId: ORDER_ITEM_ID,
      nickname: 'Balcony Fern',
      lightNote: 'Indirect sunlight',
      wateringIntervalDays: 5,
      careTips: ['Mist leaves twice a week'],
      lastWateredAt: '2026-12-29T08:00:00+07:00',
    };

    expect(schema.safeParse(validOrderItemBody).success).toBe(true);
    expect(
      schema.safeParse({ productId: PRODUCT_ID, lightNote: null, lastWateredAt: null }).success,
    ).toBe(true);
    expect(schema.safeParse({ productId: 'not-uuid' }).success).toBe(false);
    expect(schema.safeParse({ productId: PRODUCT_ID, wateringIntervalDays: 0 }).success).toBe(
      false,
    );
    expect(schema.safeParse({ productId: PRODUCT_ID, wateringIntervalDays: 31 }).success).toBe(
      false,
    );
    expect(schema.safeParse({ productId: PRODUCT_ID, nickname: '   ' }).success).toBe(false);
    expect(
      schema.safeParse({
        productId: PRODUCT_ID,
        careTips: Array.from({ length: 21 }, (_, idx) => `Tip ${idx}`),
      }).success,
    ).toBe(false);
    expect(schema.safeParse({ productId: PRODUCT_ID, lastWateredAt: '2026-12-29' }).success).toBe(
      false,
    );

    const missingSourceResult = await tool.handler(
      { nickname: 'No source' },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );
    expect(missingSourceResult).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'Provide exactly one of orderItemId or productId.' }],
    });
    expect(mockClient.request).not.toHaveBeenCalled();

    const bothSourcesResult = await tool.handler(
      { orderItemId: ORDER_ITEM_ID, productId: PRODUCT_ID },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );
    expect(bothSourcesResult).toEqual({
      isError: true,
      content: [{ type: 'text', text: 'Provide exactly one of orderItemId or productId.' }],
    });
    expect(mockClient.request).not.toHaveBeenCalled();

    const created = { id: CARE_PLAN_ID, ...validOrderItemBody };
    mockClient.request.mockResolvedValue(created);

    const result = await tool.handler(validOrderItemBody, {
      authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] },
    });

    expect(mockClient.request).toHaveBeenCalledWith(
      'POST',
      '/care-plans',
      {
        authorization: 'Bearer ps_pat_plan',
        mcpTool: 'create_care_plan',
      },
      { body: validOrderItemBody },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(created);
  });

  it('update_care_plan should strip carePlanId and call PATCH /care-plans/:id', async () => {
    const tool = tools.get('update_care_plan')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(
      schema.safeParse({
        carePlanId: CARE_PLAN_ID,
        nickname: 'Living Room Monstera',
        wateringIntervalDays: 7,
        lightNote: null,
        isActive: false,
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ carePlanId: 'invalid-uuid', isActive: true }).success).toBe(false);
    expect(schema.safeParse({ carePlanId: CARE_PLAN_ID, wateringIntervalDays: 31 }).success).toBe(
      false,
    );

    const updated = { id: CARE_PLAN_ID, nickname: 'Living Room Monstera', isActive: false };
    mockClient.request.mockResolvedValue(updated);

    const result = await tool.handler(
      {
        carePlanId: CARE_PLAN_ID,
        nickname: 'Living Room Monstera',
        lightNote: null,
        isActive: false,
      },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'PATCH',
      `/care-plans/${CARE_PLAN_ID}`,
      {
        authorization: 'Bearer ps_pat_plan',
        mcpTool: 'update_care_plan',
      },
      {
        body: {
          nickname: 'Living Room Monstera',
          lightNote: null,
          isActive: false,
        },
      },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(updated);
  });

  it('log_care_action should validate actionType enum, strip carePlanId, and call POST /care-plans/:id/logs', async () => {
    const tool = tools.get('log_care_action')!;
    const schema = z.object(tool.config.inputSchema!);

    for (const actionType of ['WATER', 'FERTILIZE', 'PRUNE', 'MIST', 'NOTE'] as const) {
      expect(schema.safeParse({ carePlanId: CARE_PLAN_ID, actionType }).success).toBe(true);
    }
    expect(schema.safeParse({ carePlanId: CARE_PLAN_ID, actionType: 'REPOT' }).success).toBe(false);
    expect(schema.safeParse({ carePlanId: 'bad-id', actionType: 'WATER' }).success).toBe(false);
    expect(
      schema.safeParse({
        carePlanId: CARE_PLAN_ID,
        actionType: 'NOTE',
        note: 'n'.repeat(501),
      }).success,
    ).toBe(false);

    const logResponse = {
      log: { id: 'log-1', actionType: 'WATER' },
      carePlan: { id: CARE_PLAN_ID, isDue: false },
    };
    mockClient.request.mockResolvedValue(logResponse);

    const result = await tool.handler(
      {
        carePlanId: CARE_PLAN_ID,
        actionType: 'WATER',
        note: 'Watered thoroughly',
        performedAt: '2026-12-30T09:00:00+07:00',
      },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'POST',
      `/care-plans/${CARE_PLAN_ID}/logs`,
      {
        authorization: 'Bearer ps_pat_plan',
        mcpTool: 'log_care_action',
      },
      {
        body: {
          actionType: 'WATER',
          note: 'Watered thoroughly',
          performedAt: '2026-12-30T09:00:00+07:00',
        },
      },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(logResponse);
  });

  it('should return Agent Hub guidance when PlantShopApiError is thrown', async () => {
    const guidance =
      'Agent token lacks permission (required scope: "plan") [AGENT_SCOPE_DENIED]. Ask the user to create a new PAT with the required scope at http://localhost:5173/agent-hub.';
    mockClient.request.mockRejectedValue(
      new PlantShopApiError(403, 'AGENT_SCOPE_DENIED', 'Forbidden', guidance),
    );

    const tool = tools.get('log_care_action')!;
    const result = await tool.handler(
      { carePlanId: CARE_PLAN_ID, actionType: 'WATER' },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: guidance }],
    });
  });
});
