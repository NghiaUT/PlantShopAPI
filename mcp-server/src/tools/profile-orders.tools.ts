import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

/**
 * Registers Stage 4.3 Profile & Orders MCP tools (`T-408`, `FR-036`, scope `read`):
 * - `get_my_profile` (`GET /users/me`)
 * - `list_my_orders` (`GET /orders`)
 * - `get_order_detail` (`GET /orders/:id`)
 */
export function registerProfileOrderTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'get_my_profile',
    {
      title: 'Get My Profile',
      description:
        'Get the authenticated customer profile including greenPoints and email verification status.',
      annotations: { readOnlyHint: true },
    },
    (_args, extra) =>
      runApiTool('get_my_profile', extra, (context) => client.request('GET', '/users/me', context)),
  );

  registerMcpTool(
    server,
    'list_my_orders',
    {
      title: 'List My Orders',
      description:
        'List the authenticated customer orders with optional status filter and pagination.',
      inputSchema: {
        orderStatus: z
          .enum(['PENDING', 'CONFIRMED', 'SHIPPING', 'DELIVERED', 'CANCELLED'])
          .optional(),
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('list_my_orders', extra, (context) =>
        client.request('GET', '/orders', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'get_order_detail',
    {
      title: 'Get Order Detail',
      description: 'Get full details of a specific customer order by ID.',
      inputSchema: {
        orderId: z.string().uuid(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('get_order_detail', extra, (context) =>
        client.request('GET', `/orders/${args.orderId}`, context),
      ),
  );
}
