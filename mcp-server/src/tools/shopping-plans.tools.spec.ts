import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient, PlantShopApiError } from '../client/plantshop-api.client';
import { registerShoppingPlanTools } from './shopping-plans.tools';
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

const PLAN_ID = '44444444-4444-4444-8444-444444444444';
const PRODUCT_ID = '55555555-5555-4555-8555-555555555555';

describe('Shopping Plans MCP Tools (T-408)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerShoppingPlanTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register all 4 shopping plan tools with expected readOnlyHint', () => {
    expect(Array.from(tools.keys())).toEqual([
      'list_shopping_plans',
      'create_shopping_plan',
      'update_shopping_plan',
      'preview_plan_checkout',
    ]);
    expect(tools.get('list_shopping_plans')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
    expect(tools.get('create_shopping_plan')?.config.annotations).toMatchObject({
      readOnlyHint: false,
    });
    expect(tools.get('update_shopping_plan')?.config.annotations).toMatchObject({
      readOnlyHint: false,
    });
    expect(tools.get('preview_plan_checkout')?.config.annotations).toMatchObject({
      readOnlyHint: true,
    });
  });

  it('list_shopping_plans should validate status filter and call GET /shopping-plans', async () => {
    const tool = tools.get('list_shopping_plans')!;
    const schema = z.object(tool.config.inputSchema!);
    expect(schema.safeParse({ status: 'DRAFT', page: 1, limit: 10 }).success).toBe(true);
    expect(schema.safeParse({ status: 'UNKNOWN' }).success).toBe(false);

    const payload = { items: [{ id: PLAN_ID, status: 'DRAFT' }], total: 1 };
    mockClient.request.mockResolvedValue(payload);

    const result = await tool.handler(
      { status: 'DRAFT', page: 1, limit: 10 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      '/shopping-plans',
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'list_shopping_plans',
      },
      { query: { status: 'DRAFT', page: 1, limit: 10 } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(payload);
  });

  it('create_shopping_plan should validate 1-20 items and call POST /shopping-plans', async () => {
    const tool = tools.get('create_shopping_plan')!;
    const schema = z.object(tool.config.inputSchema!);

    const validBody = {
      title: 'Balcony Corner Plan',
      items: [
        {
          productId: PRODUCT_ID,
          quantity: 2,
          rationale: 'Fits low-light corner',
          warnings: ['Keep away from cats'],
        },
      ],
      spaceProfile: {
        lightRequirement: 'LOW_LIGHT' as const,
        hasPets: true,
        wateringIntervalDays: 7,
        roomNote: 'North-facing window',
      },
      budgetVnd: 500000,
      notes: 'Prefer ceramic pot',
    };

    expect(schema.safeParse(validBody).success).toBe(true);
    expect(schema.safeParse({ title: 'Empty', items: [] }).success).toBe(false);
    expect(
      schema.safeParse({
        title: 'Too many',
        items: Array.from({ length: 21 }, () => ({ productId: PRODUCT_ID, quantity: 1 })),
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ title: 'Low budget', items: validBody.items, budgetVnd: 500 }).success,
    ).toBe(false);

    const created = { id: PLAN_ID, ...validBody, status: 'DRAFT' };
    mockClient.request.mockResolvedValue(created);

    const result = await tool.handler(validBody, {
      authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] },
    });

    expect(mockClient.request).toHaveBeenCalledWith(
      'POST',
      '/shopping-plans',
      {
        authorization: 'Bearer ps_pat_plan',
        mcpTool: 'create_shopping_plan',
      },
      { body: validBody },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(created);
  });

  it('update_shopping_plan should strip planId from body and call PATCH /shopping-plans/:id', async () => {
    const tool = tools.get('update_shopping_plan')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(
      schema.safeParse({ planId: PLAN_ID, title: 'Updated Plan', budgetVnd: null }).success,
    ).toBe(true);
    expect(schema.safeParse({ planId: 'not-uuid', title: 'Updated Plan' }).success).toBe(false);

    const updated = { id: PLAN_ID, title: 'Updated Plan' };
    mockClient.request.mockResolvedValue(updated);

    const result = await tool.handler(
      { planId: PLAN_ID, title: 'Updated Plan', notes: null },
      { authInfo: { token: 'Bearer ps_pat_plan', clientId: 'c1', scopes: ['plan'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'PATCH',
      `/shopping-plans/${PLAN_ID}`,
      {
        authorization: 'Bearer ps_pat_plan',
        mcpTool: 'update_shopping_plan',
      },
      { body: { title: 'Updated Plan', notes: null } },
    );
    expect(JSON.parse((result.content[0] as { text: string }).text)).toEqual(updated);
  });

  it('preview_plan_checkout should call GET /shopping-plans/:id/checkout-preview and return handoffUrl', async () => {
    const tool = tools.get('preview_plan_checkout')!;
    const schema = z.object(tool.config.inputSchema!);
    expect(schema.safeParse({ planId: PLAN_ID, usedPoints: 10 }).success).toBe(true);
    expect(schema.safeParse({ planId: PLAN_ID, usedPoints: -1 }).success).toBe(false);

    const preview = {
      planId: PLAN_ID,
      subtotal: 320000,
      discountAmount: 10000,
      shippingFee: 30000,
      totalAmount: 340000,
      handoffUrl: `http://localhost:5173/checkout?planId=${PLAN_ID}`,
    };
    mockClient.request.mockResolvedValue(preview);

    const withPointsResult = await tool.handler(
      { planId: PLAN_ID, usedPoints: 10 },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(mockClient.request).toHaveBeenCalledWith(
      'GET',
      `/shopping-plans/${PLAN_ID}/checkout-preview`,
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'preview_plan_checkout',
      },
      { query: { usedPoints: 10 } },
    );
    expect(JSON.parse((withPointsResult.content[0] as { text: string }).text)).toEqual(preview);

    await tool.handler(
      { planId: PLAN_ID },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );
    expect(mockClient.request).toHaveBeenLastCalledWith(
      'GET',
      `/shopping-plans/${PLAN_ID}/checkout-preview`,
      {
        authorization: 'Bearer ps_pat_read',
        mcpTool: 'preview_plan_checkout',
      },
      { query: undefined },
    );
  });

  it('should return Agent Hub / handoffUrl guidance when create_shopping_plan fails with AGENT_SCOPE_DENIED', async () => {
    const guidance =
      'Agent token lacks permission (required scope: "plan") [AGENT_SCOPE_DENIED]. Ask the user to create a new PAT with the required scope at http://localhost:5173/agent-hub, or use preview_plan_checkout to generate a handoffUrl for manual Web checkout.';
    mockClient.request.mockRejectedValue(
      new PlantShopApiError(403, 'AGENT_SCOPE_DENIED', 'Forbidden', guidance),
    );

    const tool = tools.get('create_shopping_plan')!;
    const result = await tool.handler(
      { title: 'Plan', items: [{ productId: PRODUCT_ID, quantity: 1 }] },
      { authInfo: { token: 'Bearer ps_pat_read', clientId: 'c1', scopes: ['read'] } },
    );

    expect(result).toEqual({
      isError: true,
      content: [{ type: 'text', text: guidance }],
    });
  });

  it('create_shopping_plan zod schema should reject empty/overlong title, quantity < 1 or > 99, > 10 warnings, and notes > 1000 chars', () => {
    const schema = z.object(tools.get('create_shopping_plan')!.config.inputSchema!);
    const validItem = { productId: PRODUCT_ID, quantity: 1 };

    expect(schema.safeParse({ title: '', items: [validItem] }).success).toBe(false);
    expect(schema.safeParse({ title: 'x'.repeat(161), items: [validItem] }).success).toBe(false);
    expect(
      schema.safeParse({ title: 'Plan', items: [{ productId: PRODUCT_ID, quantity: 0 }] }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ title: 'Plan', items: [{ productId: PRODUCT_ID, quantity: 100 }] })
        .success,
    ).toBe(false);
    expect(
      schema.safeParse({
        title: 'Plan',
        items: [
          {
            productId: PRODUCT_ID,
            quantity: 1,
            warnings: Array.from({ length: 11 }, (_, idx) => `w${idx}`),
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ title: 'Plan', items: [validItem], notes: 'n'.repeat(1001) }).success,
    ).toBe(false);
  });

  it('update_shopping_plan zod schema should reject empty items array, budgetVnd < 1000, and empty title', () => {
    const schema = z.object(tools.get('update_shopping_plan')!.config.inputSchema!);

    expect(schema.safeParse({ planId: PLAN_ID, items: [] }).success).toBe(false);
    expect(schema.safeParse({ planId: PLAN_ID, budgetVnd: 999 }).success).toBe(false);
    expect(schema.safeParse({ planId: PLAN_ID, title: '' }).success).toBe(false);
  });
});
