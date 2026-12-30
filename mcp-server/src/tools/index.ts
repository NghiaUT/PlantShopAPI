import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerAgentOrderTools } from './agent-orders.tools';
import { registerCarePlanTools } from './care-plans.tools';
import { registerCatalogTools } from './catalog.tools';
import { registerProfileOrderTools } from './profile-orders.tools';
import { registerShoppingPlanTools } from './shopping-plans.tools';
import { registerWishlistNotifyTools } from './wishlist-notify.tools';

/**
 * Registers MCP Tools on the server instance (`T-408`, `T-411`, `T-413`).
 */
export function registerTools(server: McpServer, client: PlantShopApiClient): void {
  // Stage 4.3 (T-408): 14 tools across 4 groups
  registerCatalogTools(server, client);
  registerProfileOrderTools(server, client);
  registerWishlistNotifyTools(server, client);
  registerShoppingPlanTools(server, client);

  // Stage 4.4 (T-411): 5 Care Plan tools
  registerCarePlanTools(server, client);

  // Stage 4.5 (T-413): 2 Direct Order tools
  registerAgentOrderTools(server, client);
}
