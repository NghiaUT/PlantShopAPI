import { createMcpExpressApp } from './app';
import { PlantShopApiClient } from './client/plantshop-api.client';
import { loadMcpEnv } from './config/env';

/**
 * Standalone MCP Server bootstrap entrypoint (`T-407`, `ADR-017`).
 */
export function bootstrap(): void {
  const env = loadMcpEnv();
  const client = new PlantShopApiClient(env.apiBaseUrl, env.frontendBaseUrl);
  const app = createMcpExpressApp(env, client);

  const server = app.listen(env.mcpPort, '0.0.0.0', () => {
    console.log(`PlantShop MCP Server listening on port ${env.mcpPort}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`Received ${signal}, shutting down PlantShop MCP Server...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

if (require.main === module) {
  bootstrap();
}
