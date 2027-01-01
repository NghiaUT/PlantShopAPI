import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

/**
 * Registers Stage 4.5 Direct Order MCP tools (`T-413`, `FR-036`, `US-24`, scope `order`):
 * - `place_cod_order_from_plan` (`POST /orders`, `destructiveHint: true`)
 * - `cancel_agent_order` (`PATCH /orders/:id/cancel`, `destructiveHint: true`)
 */
export function registerAgentOrderTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'place_cod_order_from_plan',
    {
      title: 'Place COD Order From Plan',
      description:
        'Place a Cash-on-Delivery (COD) order directly from a DRAFT shopping plan using the PAT fixed shipping address and guardrails (requires scope "order").',
      inputSchema: {
        shoppingPlanId: z.string().uuid(),
        usedPoints: z.number().int().min(0).optional(),
      },
      annotations: { destructiveHint: true },
    },
    (args, extra) =>
      runApiTool('place_cod_order_from_plan', extra, (context) => {
        const body: {
          shoppingPlanId: string;
          paymentMethod: 'COD';
          usedPoints?: number;
        } = {
          shoppingPlanId: args.shoppingPlanId,
          paymentMethod: 'COD',
        };
        if (args.usedPoints !== undefined) {
          body.usedPoints = args.usedPoints;
        }
        return client.request('POST', '/orders', context, { body });
      }),
  );

  registerMcpTool(
    server,
    'cancel_agent_order',
    {
      title: 'Cancel Agent Order',
      description:
        'Cancel a PENDING/UNPAID order that was created by the current Agent PAT (requires scope "order").',
      inputSchema: {
        orderId: z.string().uuid(),
        cancelReason: z.string().trim().max(500).optional(),
      },
      annotations: { destructiveHint: true },
    },
    (args, extra) =>
      runApiTool('cancel_agent_order', extra, (context) => {
        const body = args.cancelReason !== undefined ? { cancelReason: args.cancelReason } : {};
        return client.request('PATCH', `/orders/${args.orderId}/cancel`, context, { body });
      }),
  );
}
