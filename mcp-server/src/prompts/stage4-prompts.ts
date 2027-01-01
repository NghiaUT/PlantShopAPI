import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { GetPromptResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';

type PromptArgsShape = Record<string, z.ZodTypeAny>;

function registerMcpPrompt<TArgs extends PromptArgsShape = Record<string, never>>(
  server: McpServer,
  name: string,
  config: {
    title?: string;
    description?: string;
    argsSchema?: TArgs;
  },
  cb: (
    args: TArgs extends Record<string, never> ? Record<string, never> : z.infer<z.ZodObject<TArgs>>,
  ) => GetPromptResult | Promise<GetPromptResult>,
): void {
  type RegisterConfig = Parameters<McpServer['registerPrompt']>[1];
  type RegisterCallback = Parameters<McpServer['registerPrompt']>[2];

  const wrappedCb = (...callArgs: unknown[]): GetPromptResult | Promise<GetPromptResult> => {
    if (config.argsSchema) {
      const [args] = callArgs as [z.infer<z.ZodObject<TArgs>>];
      return cb(
        args as TArgs extends Record<string, never>
          ? Record<string, never>
          : z.infer<z.ZodObject<TArgs>>,
      );
    }
    return cb(
      {} as TArgs extends Record<string, never>
        ? Record<string, never>
        : z.infer<z.ZodObject<TArgs>>,
    );
  };

  server.registerPrompt(
    name,
    config as unknown as RegisterConfig,
    wrappedCb as unknown as RegisterCallback,
  );
}

/**
 * Registers Stage 4.3 & 4.4 MCP Prompts (`T-408`, `T-411`, `FR-036`):
 * - `plan-green-space`
 * - `track-orders-and-restock`
 * - `daily-plant-care-briefing`
 */
export function registerStage4Prompts(server: McpServer, _client: PlantShopApiClient): void {
  registerMcpPrompt(
    server,
    'plan-green-space',
    {
      title: 'Plan Green Space',
      description:
        'Guide the user through light, pets, watering frequency, and budget to build a PlantShop shopping plan and Web handoffUrl.',
      argsSchema: {
        budgetVnd: z.string().optional(),
        hasPets: z.string().optional(),
      },
    },
    (args) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Help me plan a green space in PlantShop (budgetVnd: ${args.budgetVnd ?? 'ask user'}, hasPets: ${args.hasPets ?? 'ask user'}).`,
              'Follow this workflow:',
              '1. Confirm lightRequirement (LOW_LIGHT | MEDIUM_LIGHT | BRIGHT_LIGHT), hasPets, wateringIntervalDays (1-30), and optional budgetVnd.',
              '2. Call recommend_plants to find matching plants, then call get_product_detail on top candidates to inspect stock and recommendedAccessories (pots/soils).',
              '3. Call create_shopping_plan with the selected items (including rationale and any pet/care warnings), spaceProfile, and budgetVnd.',
              '4. Call preview_plan_checkout on the created planId and share the live pricing breakdown and handoffUrl so I can review and pay on the Web.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  registerMcpPrompt(
    server,
    'track-orders-and-restock',
    {
      title: 'Track Orders and Restock',
      description:
        'Summarize active orders, wishlist items, and recent restock or agent notifications.',
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Please give me a concise status briefing on my PlantShop account:',
              '1. Call list_my_orders to check active and recent orders.',
              '2. Call list_wishlist to check saved items and their current stock availability.',
              '3. Call list_notifications to highlight unread restock alerts and any AGENT_ORDER_PLACED alerts.',
            ].join('\n'),
          },
        },
      ],
    }),
  );

  registerMcpPrompt(
    server,
    'daily-plant-care-briefing',
    {
      title: 'Daily Plant Care Briefing',
      description:
        'Check due or overdue plants, explain careTips, and propose log_care_action when the user confirms care.',
    },
    () => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              'Please give me my daily plant care briefing in PlantShop:',
              '1. Call get_due_care_tasks to fetch active plants that are due or overdue for watering today (GMT+7).',
              '2. Summarize each due/overdue plant with its nickname, overdueDays, lightNote, and explain its careTips clearly.',
              '3. Ask me which plants I have cared for today, and propose calling log_care_action (e.g. WATER, FERTILIZE, PRUNE, MIST, or NOTE) once I confirm.',
            ].join('\n'),
          },
        },
      ],
    }),
  );
}
