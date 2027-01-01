import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

const spaceProfileSchema = z.object({
  lightRequirement: z.enum(['LOW_LIGHT', 'MEDIUM_LIGHT', 'BRIGHT_LIGHT']).optional(),
  hasPets: z.boolean().optional(),
  wateringIntervalDays: z.number().int().min(1).max(30).optional(),
  roomNote: z.string().max(300).optional(),
});

const planItemSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(99),
  rationale: z.string().max(500).optional(),
  warnings: z.array(z.string().min(1).max(200)).max(10).optional(),
});

/**
 * Registers Stage 4.3 Shopping Plans MCP tools (`T-408`, `FR-036`, `US-21`):
 * - `list_shopping_plans` (`GET /shopping-plans`, scope `read`)
 * - `create_shopping_plan` (`POST /shopping-plans`, scope `plan`)
 * - `update_shopping_plan` (`PATCH /shopping-plans/:id`, scope `plan`)
 * - `preview_plan_checkout` (`GET /shopping-plans/:id/checkout-preview`, scope `read`)
 */
export function registerShoppingPlanTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'list_shopping_plans',
    {
      title: 'List Shopping Plans',
      description: 'List customer shopping plans with optional status filter and pagination.',
      inputSchema: {
        status: z.enum(['DRAFT', 'CONVERTED', 'ARCHIVED']).optional(),
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('list_shopping_plans', extra, (context) =>
        client.request('GET', '/shopping-plans', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'create_shopping_plan',
    {
      title: 'Create Shopping Plan',
      description:
        'Create a DRAFT shopping plan with 1-20 items, spaceProfile, budgetVnd, and notes.',
      inputSchema: {
        title: z.string().min(1).max(160),
        items: z.array(planItemSchema).min(1).max(20),
        spaceProfile: spaceProfileSchema.optional(),
        budgetVnd: z.number().int().min(1000).optional(),
        notes: z.string().max(1000).optional(),
      },
      annotations: { readOnlyHint: false },
    },
    (args, extra) =>
      runApiTool('create_shopping_plan', extra, (context) =>
        client.request('POST', '/shopping-plans', context, {
          body: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'update_shopping_plan',
    {
      title: 'Update Shopping Plan',
      description:
        'Update an existing DRAFT shopping plan (title, items, spaceProfile, budgetVnd, notes).',
      inputSchema: {
        planId: z.string().uuid(),
        title: z.string().min(1).max(160).optional(),
        items: z.array(planItemSchema).min(1).max(20).optional(),
        spaceProfile: spaceProfileSchema.nullable().optional(),
        budgetVnd: z.number().int().min(1000).nullable().optional(),
        notes: z.string().max(1000).nullable().optional(),
      },
      annotations: { readOnlyHint: false },
    },
    (args, extra) =>
      runApiTool('update_shopping_plan', extra, (context) => {
        const { planId, ...body } = args;
        return client.request('PATCH', `/shopping-plans/${planId}`, context, {
          body,
        });
      }),
  );

  registerMcpTool(
    server,
    'preview_plan_checkout',
    {
      title: 'Preview Plan Checkout',
      description:
        'Compute live pricing, stock checks, and Web handoffUrl for a shopping plan without locking stock.',
      inputSchema: {
        planId: z.string().uuid(),
        usedPoints: z.number().int().min(0).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('preview_plan_checkout', extra, (context) =>
        client.request('GET', `/shopping-plans/${args.planId}/checkout-preview`, context, {
          query: args.usedPoints !== undefined ? { usedPoints: args.usedPoints } : undefined,
        }),
      ),
  );
}
