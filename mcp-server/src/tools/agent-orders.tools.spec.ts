import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerAgentOrderTools } from './agent-orders.tools';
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

function createFetchResponse(
  status: number,
  body: unknown,
  statusText = 'Error',
): globalThis.Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: jest.fn().mockResolvedValue(JSON.stringify(body)),
  } as unknown as globalThis.Response;
}

const VALID_PLAN_UUID = '11111111-1111-4111-8111-111111111111';
const VALID_ORDER_UUID = '22222222-2222-4222-8222-222222222222';
const AUTH_EXTRA: McpRequestExtra = {
  authInfo: { token: 'Bearer ps_pat_order_123', clientId: 'c1', scopes: ['order'] },
};

describe('Agent Direct Order MCP Tools (T-413)', () => {
  let mockClient: jest.Mocked<Pick<PlantShopApiClient, 'request'>>;
  let tools: Map<string, RegisteredToolEntry>;

  beforeEach(() => {
    mockClient = {
      request: jest.fn(),
    };
    const mock = createMockServer();
    tools = mock.tools;
    registerAgentOrderTools(mock.server, mockClient as unknown as PlantShopApiClient);
  });

  it('should register place_cod_order_from_plan and cancel_agent_order with destructiveHint: true', () => {
    expect(Array.from(tools.keys())).toEqual(['place_cod_order_from_plan', 'cancel_agent_order']);

    for (const entry of tools.values()) {
      expect(entry.config.annotations).toMatchObject({ destructiveHint: true });
    }
  });

  it('place_cod_order_from_plan should validate shoppingPlanId/usedPoints and call POST /orders with paymentMethod COD', async () => {
    const tool = tools.get('place_cod_order_from_plan')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({ shoppingPlanId: VALID_PLAN_UUID }).success).toBe(true);
    expect(schema.safeParse({ shoppingPlanId: VALID_PLAN_UUID, usedPoints: 0 }).success).toBe(true);
    expect(schema.safeParse({ shoppingPlanId: VALID_PLAN_UUID, usedPoints: 150 }).success).toBe(
      true,
    );
    expect(schema.safeParse({ shoppingPlanId: 'not-a-uuid' }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
    expect(schema.safeParse({ shoppingPlanId: VALID_PLAN_UUID, usedPoints: -1 }).success).toBe(
      false,
    );
    expect(schema.safeParse({ shoppingPlanId: VALID_PLAN_UUID, usedPoints: 1.5 }).success).toBe(
      false,
    );

    const createdOrder = {
      id: VALID_ORDER_UUID,
      paymentMethod: 'COD',
      status: 'PENDING',
      totalAmount: 350000,
    };
    mockClient.request.mockResolvedValueOnce(createdOrder);

    const resultWithoutPoints = await tool.handler({ shoppingPlanId: VALID_PLAN_UUID }, AUTH_EXTRA);

    expect(mockClient.request).toHaveBeenCalledWith(
      'POST',
      '/orders',
      {
        authorization: 'Bearer ps_pat_order_123',
        mcpTool: 'place_cod_order_from_plan',
      },
      {
        body: {
          shoppingPlanId: VALID_PLAN_UUID,
          paymentMethod: 'COD',
        },
      },
    );
    expect(JSON.parse((resultWithoutPoints.content[0] as { text: string }).text)).toEqual(
      createdOrder,
    );

    mockClient.request.mockResolvedValueOnce(createdOrder);
    await tool.handler({ shoppingPlanId: VALID_PLAN_UUID, usedPoints: 100 }, AUTH_EXTRA);

    expect(mockClient.request).toHaveBeenLastCalledWith(
      'POST',
      '/orders',
      {
        authorization: 'Bearer ps_pat_order_123',
        mcpTool: 'place_cod_order_from_plan',
      },
      {
        body: {
          shoppingPlanId: VALID_PLAN_UUID,
          paymentMethod: 'COD',
          usedPoints: 100,
        },
      },
    );
  });

  it('place_cod_order_from_plan should return actionable handoff guidance on guardrail/scope/VNPay errors', async () => {
    const realClient = new PlantShopApiClient(
      'http://localhost:3000/api/v1',
      'http://localhost:5173',
    );
    const realMock = createMockServer();
    registerAgentOrderTools(realMock.server, realClient);
    const tool = realMock.tools.get('place_cod_order_from_plan')!;

    const fetchSpy = jest.spyOn(global, 'fetch');
    try {
      const cases = [
        {
          status: 403,
          code: 'AGENT_ORDER_AMOUNT_EXCEEDED',
          message: 'Subtotal exceeds PAT maxOrderSubtotal',
          expectedSubstrings: [
            'AGENT_ORDER_AMOUNT_EXCEEDED',
            'preview_plan_checkout',
            'handoffUrl',
            'http://localhost:5173/agent-hub',
          ],
        },
        {
          status: 429,
          code: 'AGENT_DAILY_ORDER_LIMIT_EXCEEDED',
          message: 'Daily order limit reached',
          expectedSubstrings: [
            'AGENT_DAILY_ORDER_LIMIT_EXCEEDED',
            'preview_plan_checkout',
            'handoffUrl',
            'http://localhost:5173/agent-hub',
          ],
        },
        {
          status: 403,
          code: 'AGENT_PAYMENT_METHOD_NOT_ALLOWED',
          message: 'Only COD is allowed for Agent PAT',
          expectedSubstrings: [
            'AGENT_PAYMENT_METHOD_NOT_ALLOWED',
            'VNPay',
            'preview_plan_checkout',
            'handoffUrl',
          ],
        },
        {
          status: 403,
          code: 'AGENT_POINTS_NOT_ALLOWED',
          message: 'Points are disabled for this PAT',
          expectedSubstrings: [
            'AGENT_POINTS_NOT_ALLOWED',
            'usedPoints',
            'preview_plan_checkout',
            'handoffUrl',
          ],
        },
        {
          status: 403,
          code: 'AGENT_SCOPE_DENIED',
          message: 'Missing order scope',
          details: { requiredScope: 'order' },
          expectedSubstrings: [
            'AGENT_SCOPE_DENIED',
            'required scope: "order"',
            'preview_plan_checkout',
            'http://localhost:5173/agent-hub',
          ],
        },
      ];

      for (const testCase of cases) {
        fetchSpy.mockResolvedValueOnce(
          createFetchResponse(testCase.status, {
            success: false,
            error: {
              code: testCase.code,
              message: testCase.message,
              details: testCase.details,
            },
          }),
        );

        const result = await tool.handler({ shoppingPlanId: VALID_PLAN_UUID }, AUTH_EXTRA);
        expect(result.isError).toBe(true);
        const text = (result.content[0] as { text: string }).text;
        for (const expected of testCase.expectedSubstrings) {
          expect(text).toContain(expected);
        }
      }
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('cancel_agent_order should validate orderId/cancelReason and call PATCH /orders/:id/cancel', async () => {
    const tool = tools.get('cancel_agent_order')!;
    const schema = z.object(tool.config.inputSchema!);

    expect(schema.safeParse({ orderId: VALID_ORDER_UUID }).success).toBe(true);
    expect(
      schema.safeParse({ orderId: VALID_ORDER_UUID, cancelReason: '  Changed mind  ' }).data,
    ).toEqual({
      orderId: VALID_ORDER_UUID,
      cancelReason: 'Changed mind',
    });
    expect(schema.safeParse({ orderId: 'invalid-uuid' }).success).toBe(false);
    expect(
      schema.safeParse({ orderId: VALID_ORDER_UUID, cancelReason: 'a'.repeat(501) }).success,
    ).toBe(false);

    const cancelledOrder = { id: VALID_ORDER_UUID, status: 'CANCELLED' };
    mockClient.request.mockResolvedValueOnce(cancelledOrder);

    const resultNoReason = await tool.handler({ orderId: VALID_ORDER_UUID }, AUTH_EXTRA);
    expect(mockClient.request).toHaveBeenCalledWith(
      'PATCH',
      `/orders/${VALID_ORDER_UUID}/cancel`,
      {
        authorization: 'Bearer ps_pat_order_123',
        mcpTool: 'cancel_agent_order',
      },
      { body: {} },
    );
    expect(JSON.parse((resultNoReason.content[0] as { text: string }).text)).toEqual(
      cancelledOrder,
    );

    mockClient.request.mockResolvedValueOnce(cancelledOrder);
    await tool.handler(
      { orderId: VALID_ORDER_UUID, cancelReason: 'Ordered wrong pot size' },
      AUTH_EXTRA,
    );
    expect(mockClient.request).toHaveBeenLastCalledWith(
      'PATCH',
      `/orders/${VALID_ORDER_UUID}/cancel`,
      {
        authorization: 'Bearer ps_pat_order_123',
        mcpTool: 'cancel_agent_order',
      },
      { body: { cancelReason: 'Ordered wrong pot size' } },
    );
  });

  it('cancel_agent_order should return actionable web-cancel guidance on AGENT_ORDER_CANCEL_FORBIDDEN', async () => {
    const realClient = new PlantShopApiClient(
      'http://localhost:3000/api/v1',
      'http://localhost:5173',
    );
    const realMock = createMockServer();
    registerAgentOrderTools(realMock.server, realClient);
    const tool = realMock.tools.get('cancel_agent_order')!;

    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce(
      createFetchResponse(403, {
        success: false,
        error: {
          code: 'AGENT_ORDER_CANCEL_FORBIDDEN',
          message: 'Order was not created by this PAT',
        },
      }),
    );

    try {
      const result = await tool.handler({ orderId: VALID_ORDER_UUID }, AUTH_EXTRA);

      const [calledUrl, calledInit] = fetchSpy.mock.calls[0] as [string, RequestInit];
      expect(calledUrl).toBe(`http://localhost:3000/api/v1/orders/${VALID_ORDER_UUID}/cancel`);
      expect(calledInit.method).toBe('PATCH');
      expect(calledInit.headers).toMatchObject({
        Authorization: 'Bearer ps_pat_order_123',
        'X-MCP-Tool': 'cancel_agent_order',
      });
      expect(result.isError).toBe(true);
      const text = (result.content[0] as { text: string }).text;
      expect(text).toContain('AGENT_ORDER_CANCEL_FORBIDDEN');
      expect(text).toContain('http://localhost:5173/orders');
      expect(text).toContain('preview_plan_checkout');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
