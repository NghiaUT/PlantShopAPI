import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerStage4Prompts } from './stage4-prompts';

/**
 * Registers MCP Prompts on the server instance (`T-408`, `T-411`).
 */
export function registerPrompts(server: McpServer, client: PlantShopApiClient): void {
  // Stage 4.3 (T-408): 2 prompts
  registerStage4Prompts(server, client);

  // Stage 4.4 (T-411) Prompt `daily-plant-care-briefing` will be registered later.
}
