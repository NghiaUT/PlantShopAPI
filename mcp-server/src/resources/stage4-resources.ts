import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { buildApiContext } from '../tools/tool-helpers';

/**
 * Registers Stage 4.3 & 4.4 MCP Resources (`T-408`, `T-411`, `FR-036`):
 * - `plantshop://categories` (Guest)
 * - `plantshop://me/summary` (`read`)
 * - `plantshop://plans/{planId}` (`read`)
 * - `plantshop://care/due` (`read`)
 */
export function registerStage4Resources(server: McpServer, client: PlantShopApiClient): void {
  server.registerResource(
    'categories',
    'plantshop://categories',
    {
      title: 'PlantShop Categories',
      description: 'Active categories available in PlantShop.',
      mimeType: 'application/json',
    },
    async (uri, extra) => {
      const data = await client.request(
        'GET',
        '/categories',
        buildApiContext('resource:categories', extra),
      );
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(data, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'me-summary',
    'plantshop://me/summary',
    {
      title: 'My PlantShop Summary',
      description:
        'Authenticated customer profile, recent orders, and recent notifications summary.',
      mimeType: 'application/json',
    },
    async (uri, extra) => {
      const context = buildApiContext('resource:me-summary', extra);
      const [profile, recentOrders, notifications] = await Promise.all([
        client.request('GET', '/users/me', context),
        client.request('GET', '/orders', context, { query: { page: 1, limit: 5 } }),
        client.request('GET', '/notifications', context, { query: { page: 1, limit: 10 } }),
      ]);

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({ profile, recentOrders, notifications }, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'shopping-plan-detail',
    new ResourceTemplate('plantshop://plans/{planId}', { list: undefined }),
    {
      title: 'Shopping Plan Detail',
      description: 'Details of a customer shopping plan by ID.',
      mimeType: 'application/json',
    },
    async (uri, variables, extra) => {
      const rawPlanId = Array.isArray(variables.planId) ? variables.planId[0] : variables.planId;
      const data = await client.request(
        'GET',
        `/shopping-plans/${encodeURIComponent(rawPlanId)}`,
        buildApiContext('resource:shopping-plan-detail', extra),
      );

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(data, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    'care-due',
    'plantshop://care/due',
    {
      title: 'Due Plant Care Tasks',
      description: 'Active plant care plans due or overdue for watering today (GMT+7).',
      mimeType: 'application/json',
    },
    async (uri, extra) => {
      const data = await client.request(
        'GET',
        '/care-plans/due',
        buildApiContext('resource:care-due', extra),
      );

      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(data, null, 2),
          },
        ],
      };
    },
  );
}
