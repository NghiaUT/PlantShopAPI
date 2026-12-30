import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import { registerMcpTool, runApiTool } from './tool-helpers';

/**
 * Registers Stage 4.3 Guest Catalog MCP tools (`T-408`, `FR-036`):
 * - `list_categories` (`GET /categories`)
 * - `search_products` (`GET /products`)
 * - `get_product_detail` (`GET /products/:id`)
 * - `recommend_plants` (`POST /products/recommend`)
 */
export function registerCatalogTools(server: McpServer, client: PlantShopApiClient): void {
  registerMcpTool(
    server,
    'list_categories',
    {
      title: 'List Categories',
      description: 'List active plant and accessory categories in PlantShop.',
      annotations: { readOnlyHint: true },
    },
    (_args, extra) =>
      runApiTool('list_categories', extra, (context) =>
        client.request('GET', '/categories', context),
      ),
  );

  registerMcpTool(
    server,
    'search_products',
    {
      title: 'Search Products',
      description: 'Search and filter PlantShop catalog products (plants, pots, soils, medicines).',
      inputSchema: {
        q: z.string().max(200).optional(),
        categoryId: z.string().uuid().optional(),
        productType: z.enum(['PLANT', 'POT', 'SOIL_FERTILIZER', 'MEDICINE']).optional(),
        minPrice: z.number().int().min(1000).max(50_000_000).optional(),
        maxPrice: z.number().int().min(1000).max(50_000_000).optional(),
        lightRequirement: z.enum(['LOW_LIGHT', 'MEDIUM_LIGHT', 'BRIGHT_LIGHT']).optional(),
        careLevel: z.enum(['EASY', 'MEDIUM', 'HARD']).optional(),
        isPetFriendly: z.boolean().optional(),
        sort: z.enum(['newest', 'price_asc', 'price_desc', 'rating_desc']).optional(),
        page: z.number().int().min(1).optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('search_products', extra, (context) =>
        client.request('GET', '/products', context, {
          query: args,
        }),
      ),
  );

  registerMcpTool(
    server,
    'get_product_detail',
    {
      title: 'Get Product Detail',
      description: 'Get full product detail, care specs, stock, and recommended pots/soils.',
      inputSchema: {
        productId: z.string().uuid(),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('get_product_detail', extra, (context) =>
        client.request('GET', `/products/${args.productId}`, context),
      ),
  );

  registerMcpTool(
    server,
    'recommend_plants',
    {
      title: 'Recommend Plants',
      description:
        'Recommend up to 10 plants matching living space light, pet safety, and watering schedule.',
      inputSchema: {
        lightRequirement: z.enum(['LOW_LIGHT', 'MEDIUM_LIGHT', 'BRIGHT_LIGHT']),
        hasPets: z.boolean(),
        wateringIntervalDays: z.number().int().min(1).max(30),
      },
      annotations: { readOnlyHint: true },
    },
    (args, extra) =>
      runApiTool('recommend_plants', extra, (context) =>
        client.request('POST', '/products/recommend', context, {
          body: args,
        }),
      ),
  );
}
