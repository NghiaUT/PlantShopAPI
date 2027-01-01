import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerStage4Resources } from './stage4-resources';

/**
 * Registers MCP Resources on the server instance (`T-408`, `T-411`).
 */
export function registerResources(server: McpServer, client: PlantShopApiClient): void {
  // Stage 4.3 (T-408): 3 resources
  registerStage4Resources(server, client);

  // Stage 4.4 (T-411) Care resource `plantshop://care/due` will be registered later.
}
