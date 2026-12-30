import express, { type Express, type Request, type Response } from 'express';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { PlantShopApiClient } from './client/plantshop-api.client';
import { McpEnvConfig } from './config/env';
import { createGuestRateLimitMiddleware } from './middleware/guest-rate-limit';
import { registerPrompts } from './prompts';
import { registerResources } from './resources';
import { registerTools } from './tools';

type AuthenticatedRequest = Request & { auth?: AuthInfo };

/**
 * Creates and configures a `McpServer` instance with tools, resources, and prompts (`T-407`, `ADR-017`).
 */
export function createMcpServer(client: PlantShopApiClient): McpServer {
  const server = new McpServer({
    name: 'plantshop-mcp-server',
    version: '0.1.0',
  });

  registerTools(server, client);
  registerResources(server, client);
  registerPrompts(server, client);

  return server;
}

/**
 * Creates the Express HTTP application exposing `GET /health` and Streamable HTTP `/mcp` (`T-407`, `FR-036`).
 */
export function createMcpExpressApp(env: McpEnvConfig, client: PlantShopApiClient): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response): void => {
    res.status(200).json({
      status: 'ok',
      service: 'plantshop-mcp-server',
    });
  });

  const guestRateLimit = createGuestRateLimitMiddleware({
    maxRequestsPerMinute: env.guestRateLimitPerMinute,
  });

  const handleMcpRequest = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
      req.auth = {
        token: authHeader,
        clientId: 'plantshop-mcp-client',
        scopes: [],
      };
    }

    const server = createMcpServer(client);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    res.on('close', () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error',
          },
          id: null,
        });
      }
    }
  };

  app.post('/mcp', guestRateLimit, (req: AuthenticatedRequest, res: Response) => {
    void handleMcpRequest(req, res);
  });
  app.get('/mcp', guestRateLimit, (req: AuthenticatedRequest, res: Response) => {
    void handleMcpRequest(req, res);
  });
  app.delete('/mcp', guestRateLimit, (req: AuthenticatedRequest, res: Response) => {
    void handleMcpRequest(req, res);
  });

  return app;
}
