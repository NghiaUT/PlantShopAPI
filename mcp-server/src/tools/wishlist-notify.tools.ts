import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

/**
 * Registers Stage 4.3 Wishlist & Notifications MCP tools (`T-408`, `FR-036`):
 * - `list_wishlist` (`GET /wishlists`, scope `read`)
 * - `manage_wishlist` (`POST|DELETE /wishlists/:productId`, scope `plan`, `idempotentHint: true`)
 * - `list_notifications` (`GET /notifications`, scope `read`)
 */
export function registerWishlistNotifyTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'list_wishlist',
    {
      title: 'List Wishlist',
      description: 'List products saved in the customer wishlist.',
      inputSchema: {
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('list_wishlist', extra, (context) =>
        client.request('GET', '/wishlists', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'manage_wishlist',
    {
      title: 'Manage Wishlist',
      description: 'Add or remove a product from the customer wishlist (idempotent).',
      inputSchema: {
        action: z.enum(['add', 'remove']),
        productId: z.string().uuid(),
      },
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    (args, extra) =>
      runApiTool('manage_wishlist', extra, (context) => {
        const method = args.action === 'add' ? 'POST' : 'DELETE';
        return client.request(method, `/wishlists/${args.productId}`, context);
      }),
  );

  registerMcpTool(
    server,
    'list_notifications',
    {
      title: 'List Notifications',
      description: 'List in-app notifications (restock alerts, order updates, agent order alerts).',
      inputSchema: {
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('list_notifications', extra, (context) =>
        client.request('GET', '/notifications', context, {
          query: args,
        }),
      ),
  );
}
