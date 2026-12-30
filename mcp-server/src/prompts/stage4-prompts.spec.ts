import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { GetPromptResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerStage4Prompts } from './stage4-prompts';

interface RegisteredPromptEntry {
  config: {
    title?: string;
    description?: string;
    argsSchema?: Record<string, z.ZodTypeAny>;
  };
  handler: (...args: unknown[]) => Promise<GetPromptResult> | GetPromptResult;
}

function createMockServer() {
  const prompts = new Map<string, RegisteredPromptEntry>();
  const server = {
    registerPrompt: jest.fn(
      (
        name: string,
        config: RegisteredPromptEntry['config'],
        handler: RegisteredPromptEntry['handler'],
      ) => {
        prompts.set(name, { config, handler });
      },
    ),
  } as unknown as McpServer;

  return { server, prompts };
}

describe('Stage 4.3 & 4.4 MCP Prompts (T-408, T-411)', () => {
  let prompts: Map<string, RegisteredPromptEntry>;

  beforeEach(() => {
    const mock = createMockServer();
    prompts = mock.prompts;
    registerStage4Prompts(mock.server, {} as PlantShopApiClient);
  });

  it('should register plan-green-space, track-orders-and-restock, and daily-plant-care-briefing prompts', () => {
    expect(Array.from(prompts.keys())).toEqual([
      'plan-green-space',
      'track-orders-and-restock',
      'daily-plant-care-briefing',
    ]);
  });

  it('plan-green-space prompt should validate optional args and return structured workflow instructions', async () => {
    const entry = prompts.get('plan-green-space')!;
    const schema = z.object(entry.config.argsSchema!);

    expect(schema.safeParse({ budgetVnd: '500000', hasPets: 'true' }).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ budgetVnd: 500000 }).success).toBe(false);

    const withArgs = await entry.handler({ budgetVnd: '500000', hasPets: 'true' });
    expect(withArgs.messages).toHaveLength(1);
    expect(withArgs.messages[0].role).toBe('user');
    const textWithArgs = (withArgs.messages[0].content as { text: string }).text;
    expect(textWithArgs).toContain('budgetVnd: 500000');
    expect(textWithArgs).toContain('hasPets: true');
    expect(textWithArgs).toContain('recommend_plants');
    expect(textWithArgs).toContain('get_product_detail');
    expect(textWithArgs).toContain('create_shopping_plan');
    expect(textWithArgs).toContain('preview_plan_checkout');
    expect(textWithArgs).toContain('handoffUrl');

    const withoutArgs = await entry.handler({});
    const textWithoutArgs = (withoutArgs.messages[0].content as { text: string }).text;
    expect(textWithoutArgs).toContain('budgetVnd: ask user');
    expect(textWithoutArgs).toContain('hasPets: ask user');
  });

  it('track-orders-and-restock prompt should return summary workflow instructions', async () => {
    const entry = prompts.get('track-orders-and-restock')!;
    expect(entry.config.argsSchema).toBeUndefined();

    const result = await entry.handler();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = (result.messages[0].content as { text: string }).text;
    expect(text).toContain('list_my_orders');
    expect(text).toContain('list_wishlist');
    expect(text).toContain('list_notifications');
    expect(text).toContain('AGENT_ORDER_PLACED');
  });

  it('daily-plant-care-briefing prompt should guide get_due_care_tasks, careTips, and log_care_action (T-411)', async () => {
    const entry = prompts.get('daily-plant-care-briefing')!;
    expect(entry.config.argsSchema).toBeUndefined();

    const result = await entry.handler();
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe('user');
    const text = (result.messages[0].content as { text: string }).text;
    expect(text).toContain('get_due_care_tasks');
    expect(text).toContain('careTips');
    expect(text).toContain('log_care_action');
    expect(text).toContain('GMT+7');
  });
});
