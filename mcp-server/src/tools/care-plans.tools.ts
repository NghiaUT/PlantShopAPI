import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

/**
 * Registers Stage 4.4 Care Plans MCP tools (`T-411`, `FR-036`, `US-23`):
 * - `list_care_plans` (`GET /care-plans`, scope `read`, `readOnlyHint: true`)
 * - `get_due_care_tasks` (`GET /care-plans/due`, scope `read`, `readOnlyHint: true`)
 * - `create_care_plan` (`POST /care-plans`, scope `plan`, `readOnlyHint: false`)
 * - `update_care_plan` (`PATCH /care-plans/:id`, scope `plan`, `readOnlyHint: false`)
 * - `log_care_action` (`POST /care-plans/:id/logs`, scope `plan`, `readOnlyHint: false`)
 */
export function registerCarePlanTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'list_care_plans',
    {
      title: 'List Care Plans',
      description: 'List customer plant care plans with optional active filter and pagination.',
      inputSchema: {
        isActive: z.boolean().optional(),
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('list_care_plans', extra, (context) =>
        client.request('GET', '/care-plans', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'get_due_care_tasks',
    {
      title: 'Get Due Care Tasks',
      description: 'List active plant care plans due or overdue for watering today (GMT+7).',
      inputSchema: {
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('get_due_care_tasks', extra, (context) =>
        client.request('GET', '/care-plans/due', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'create_care_plan',
    {
      title: 'Create Care Plan',
      description:
        'Create a plant care plan from exactly one source: an orderItemId from a DELIVERED order or a PLANT productId.',
      inputSchema: {
        orderItemId: z.string().uuid().optional(),
        productId: z.string().uuid().optional(),
        nickname: z.string().trim().min(1).max(120).optional(),
        lightNote: z.string().trim().max(200).nullable().optional(),
        wateringIntervalDays: z.number().int().min(1).max(30).optional(),
        careTips: z.array(z.string().max(300)).max(20).optional(),
        lastWateredAt: z.string().datetime({ offset: true }).nullable().optional(),
      },
      annotations: { readOnlyHint: false },
    },
    (args, extra) =>
      runApiTool('create_care_plan', extra, (context) => {
        const hasOrderItem = args.orderItemId !== undefined;
        const hasProduct = args.productId !== undefined;
        if (hasOrderItem === hasProduct) {
          throw new Error('Provide exactly one of orderItemId or productId.');
        }

        return client.request('POST', '/care-plans', context, {
          body: args,
        });
      }),
  );

  registerMcpTool(
    server,
    'update_care_plan',
    {
      title: 'Update Care Plan',
      description:
        'Update a plant care plan (nickname, wateringIntervalDays, lightNote, careTips, isActive).',
      inputSchema: {
        carePlanId: z.string().uuid(),
        nickname: z.string().trim().min(1).max(120).optional(),
        wateringIntervalDays: z.number().int().min(1).max(30).optional(),
        lightNote: z.string().trim().max(200).nullable().optional(),
        careTips: z.array(z.string().max(300)).max(20).optional(),
        isActive: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false },
    },
    (args, extra) =>
      runApiTool('update_care_plan', extra, (context) => {
        const { carePlanId, ...body } = args;
        return client.request('PATCH', `/care-plans/${carePlanId}`, context, {
          body,
        });
      }),
  );

  registerMcpTool(
    server,
    'log_care_action',
    {
      title: 'Log Care Action',
      description:
        'Log a plant care action (WATER, FERTILIZE, PRUNE, MIST, or NOTE). WATER updates lastWateredAt and recalculates the next watering date.',
      inputSchema: {
        carePlanId: z.string().uuid(),
        actionType: z.enum(['WATER', 'FERTILIZE', 'PRUNE', 'MIST', 'NOTE']),
        note: z.string().trim().max(500).nullable().optional(),
        performedAt: z.string().datetime({ offset: true }).optional(),
      },
      annotations: { readOnlyHint: false },
    },
    (args, extra) =>
      runApiTool('log_care_action', extra, (context) => {
        const { carePlanId, ...body } = args;
        return client.request('POST', `/care-plans/${carePlanId}/logs`, context, {
          body,
        });
      }),
  );
}
