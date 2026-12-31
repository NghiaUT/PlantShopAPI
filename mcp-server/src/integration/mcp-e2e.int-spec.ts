import { execFileSync, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { Server } from 'node:http';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import * as dotenv from 'dotenv';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createMcpExpressApp } from '../app';
import { PlantShopApiClient } from '../client/plantshop-api.client';
import type { McpEnvConfig } from '../config/env';

jest.setTimeout(30_000);

interface ApiEnvelope<T> {
  data: T;
}

interface LoginData {
  accessToken: string;
}

interface AgentTokenItem {
  id: string;
  name: string;
  isActive: boolean;
}

interface CreatedPatData {
  id: string;
  token: string;
}

interface PaginatedData<T> {
  data: T[];
}

interface ProductItem {
  id: string;
  name: string;
  stock: number;
  productType: string;
}

interface AuditLogItem {
  id: string;
  tokenId: string | null;
  mcpTool: string | null;
  method: string;
  path: string;
  statusCode: number;
}

interface ToolTextContent {
  type: string;
  text?: string;
}

function getEphemeralPort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Unable to acquire ephemeral port')));
        return;
      }
      const port = address.port;
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolvePort(port);
      });
    });
  });
}

async function waitForHealth(healthUrl: string, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(healthUrl);
      if (res.ok) {
        return;
      }
    } catch {
      // Server not listening yet
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for PlantShop API health at ${healthUrl}`);
}

async function fetchJson<T>(
  url: string,
  init?: RequestInit & { token?: string },
): Promise<{ status: number; body: T }> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (init?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (init?.token) {
    headers.Authorization = `Bearer ${init.token}`;
  }

  const response = await fetch(url, {
    ...init,
    headers: {
      ...headers,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });

  const text = await response.text();
  const body = (text.length > 0 ? JSON.parse(text) : {}) as T;
  return { status: response.status, body };
}

type CallToolOutput = Awaited<ReturnType<Client['callTool']>>;

function extractToolText(result: CallToolOutput): string {
  const rawContent = 'content' in result && Array.isArray(result.content) ? result.content : [];
  const contents = rawContent as ToolTextContent[];
  return contents
    .filter((item) => item.type === 'text' && typeof item.text === 'string')
    .map((item) => item.text as string)
    .join('\n');
}

function parseToolJson<T>(result: CallToolOutput): T {
  const text = extractToolText(result);
  if ('isError' in result && result.isError) {
    throw new Error(`Unexpected MCP tool error: ${text}`);
  }
  return JSON.parse(text) as T;
}

describe('IT-08: End-to-End MCP SDK Client -> mcp-server -> plantshop-api (T-416, NFR-021)', () => {
  let apiProcess: ChildProcessWithoutNullStreams | undefined;
  let mcpHttpServer: Server | undefined;
  let apiBaseUrl = '';
  let mcpEndpointUrl = '';
  let mcpConfig: McpEnvConfig;
  let customerJwt = '';
  let patId = '';
  let patToken = '';
  let plantProductId = '';

  async function connectMcpClient(
    endpointUrl: string,
    bearerToken?: string,
  ): Promise<{ client: Client; transport: StreamableHTTPClientTransport }> {
    const client = new Client({ name: 'it08-e2e-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(
      new URL(endpointUrl),
      bearerToken
        ? {
            requestInit: {
              headers: {
                Authorization: `Bearer ${bearerToken}`,
              },
            },
          }
        : undefined,
    );
    await client.connect(transport);
    return { client, transport };
  }

  beforeAll(async () => {
    const repoRoot = resolve(__dirname, '../../..');
    const envTestPath = resolve(repoRoot, '.env.test.local');
    const envPath = resolve(repoRoot, '.env');
    if (existsSync(envTestPath)) {
      dotenv.config({ path: envTestPath, quiet: true });
    }
    if (existsSync(envPath)) {
      dotenv.config({ path: envPath, quiet: true });
    }

    const configuredApiUrl = process.env.PLANTSHOP_E2E_API_URL?.trim();
    if (configuredApiUrl) {
      apiBaseUrl = configuredApiUrl.replace(/\/+$/, '');
    } else {
      const apiPort = await getEphemeralPort();
      const mainEntry = resolve(repoRoot, 'dist/main.js');
      apiProcess = spawn(process.execPath, [mainEntry], {
        cwd: repoRoot,
        env: {
          ...process.env,
          PORT: String(apiPort),
        },
      });

      await waitForHealth(`http://127.0.0.1:${apiPort}/health`);
      apiBaseUrl = `http://127.0.0.1:${apiPort}/api/v1`;
    }

    mcpConfig = {
      apiBaseUrl,
      frontendBaseUrl: 'http://localhost:5173',
      mcpPort: 0,
      guestRateLimitPerMinute: 30,
    };
    const apiClient = new PlantShopApiClient(mcpConfig.apiBaseUrl, mcpConfig.frontendBaseUrl);
    const mcpExpressApp = createMcpExpressApp(mcpConfig, apiClient);

    await new Promise<void>((resolveListen, rejectListen) => {
      const server = mcpExpressApp.listen(0, '127.0.0.1', () => {
        mcpHttpServer = server;
        const address = server.address();
        if (!address || typeof address === 'string') {
          rejectListen(new Error('Failed to bind mcp-server ephemeral port'));
          return;
        }
        mcpEndpointUrl = `http://127.0.0.1:${address.port}/mcp`;
        resolveListen();
      });
      server.on('error', rejectListen);
    });

    const customerEmail = process.env.PLANTSHOP_E2E_CUSTOMER_EMAIL ?? 'customer1@plantshop.local';
    const customerPassword = process.env.PLANTSHOP_E2E_CUSTOMER_PASSWORD ?? 'PlantShop@123';

    let loginRes = await fetchJson<ApiEnvelope<LoginData>>(`${apiBaseUrl}/auth/login`, {
      method: 'POST',
      body: JSON.stringify({ email: customerEmail, password: customerPassword }),
    });
    if (loginRes.status === 401 && !configuredApiUrl) {
      execFileSync(process.execPath, [resolve(repoRoot, 'dist/database/seeds/seed.js')], {
        cwd: repoRoot,
        env: process.env,
      });
      loginRes = await fetchJson<ApiEnvelope<LoginData>>(`${apiBaseUrl}/auth/login`, {
        method: 'POST',
        body: JSON.stringify({ email: customerEmail, password: customerPassword }),
      });
    }
    if (loginRes.status !== 200) {
      throw new Error(`Customer login failed with status ${loginRes.status}`);
    }
    customerJwt = loginRes.body.data.accessToken;

    // Ensure room for a fresh PAT if customer already has 5 active tokens
    const existingTokensRes = await fetchJson<ApiEnvelope<AgentTokenItem[]>>(
      `${apiBaseUrl}/agent-tokens`,
      { token: customerJwt },
    );
    const activeTokens = (existingTokensRes.body.data ?? []).filter((t) => t.isActive);
    for (const existing of activeTokens.filter((t) => t.name === 'IT-08 MCP E2E PAT')) {
      await fetchJson(`${apiBaseUrl}/agent-tokens/${existing.id}`, {
        method: 'DELETE',
        token: customerJwt,
      });
    }
    if (activeTokens.length >= 5) {
      await fetchJson(`${apiBaseUrl}/agent-tokens/${activeTokens[0].id}`, {
        method: 'DELETE',
        token: customerJwt,
      });
    }

    const createPatRes = await fetchJson<ApiEnvelope<CreatedPatData>>(
      `${apiBaseUrl}/agent-tokens`,
      {
        method: 'POST',
        token: customerJwt,
        body: JSON.stringify({
          name: 'IT-08 MCP E2E PAT',
          scopes: ['read', 'plan', 'order'],
          expiresInDays: 7,
          allowUsePoints: false,
          maxOrdersPerDay: 5,
          maxOrderSubtotal: 2_000_000,
          shippingReceiverName: 'IT-08 MCP User',
          shippingPhone: '0912345678',
          shippingAddress: '123 Đường Láng, Đống Đa, Hà Nội',
        }),
      },
    );
    if (createPatRes.status !== 201) {
      throw new Error(`PAT creation failed with status ${createPatRes.status}`);
    }
    patId = createPatRes.body.data.id;
    patToken = createPatRes.body.data.token;

    const productsRes = await fetchJson<ApiEnvelope<ProductItem[]>>(
      `${apiBaseUrl}/products?productType=PLANT&limit=10`,
    );
    const availablePlant = productsRes.body.data.find((p) => p.stock >= 1);
    if (!availablePlant) {
      throw new Error('No available PLANT product with stock >= 1 found for IT-08');
    }
    plantProductId = availablePlant.id;
  });

  afterAll(async () => {
    if (patId && customerJwt) {
      await fetchJson(`${apiBaseUrl}/agent-tokens/${patId}`, {
        method: 'DELETE',
        token: customerJwt,
      }).catch(() => undefined);
    }

    if (mcpHttpServer) {
      await new Promise<void>((resolveClose) => {
        mcpHttpServer?.close(() => resolveClose());
      });
    }

    if (apiProcess) {
      apiProcess.kill();
    }
  });

  it('should allow Guest MCP Client to call search_products and recommend_plants, and return Agent Hub guidance on auth-required tools', async () => {
    const { client, transport } = await connectMcpClient(mcpEndpointUrl);
    try {
      const searchResult = await client.callTool({
        name: 'search_products',
        arguments: { productType: 'PLANT', limit: 5 },
      });
      const searchData = parseToolJson<PaginatedData<ProductItem>>(searchResult);
      expect(searchData.data.length).toBeGreaterThan(0);

      const recommendResult = await client.callTool({
        name: 'recommend_plants',
        arguments: {
          lightRequirement: 'MEDIUM_LIGHT',
          hasPets: true,
          wateringIntervalDays: 5,
        },
      });
      const recommendData = parseToolJson<unknown[]>(recommendResult);
      expect(Array.isArray(recommendData)).toBe(true);

      const authErrorResult = await client.callTool({
        name: 'create_shopping_plan',
        arguments: {
          title: 'Guest Unauthorized Plan',
          items: [{ productId: plantProductId, quantity: 1 }],
        },
      });
      expect(authErrorResult.isError).toBe(true);
      expect(extractToolText(authErrorResult)).toContain('/agent-hub');
    } finally {
      await transport.close();
    }
  });

  it('should execute full Customer PAT workflow via MCP SDK Client: create_shopping_plan -> preview_plan_checkout (with handoffUrl) -> create_care_plan -> get_due_care_tasks -> log_care_action -> place_cod_order_from_plan', async () => {
    const { client, transport } = await connectMcpClient(mcpEndpointUrl, patToken);
    try {
      const createdPlanResult = await client.callTool({
        name: 'create_shopping_plan',
        arguments: {
          title: 'IT-08 MCP Shopping Plan',
          items: [{ productId: plantProductId, quantity: 1 }],
        },
      });
      const createdPlan = parseToolJson<{ id: string; status: string }>(createdPlanResult);
      expect(createdPlan.status).toBe('DRAFT');

      const previewResult = await client.callTool({
        name: 'preview_plan_checkout',
        arguments: { planId: createdPlan.id },
      });
      const preview = parseToolJson<{
        planId: string;
        canCheckout: boolean;
        handoffUrl: string;
      }>(previewResult);
      expect(preview.planId).toBe(createdPlan.id);
      expect(preview.canCheckout).toBe(true);
      expect(preview.handoffUrl).toContain(`/agent/checkout/${createdPlan.id}`);

      const createCareResult = await client.callTool({
        name: 'create_care_plan',
        arguments: {
          productId: plantProductId,
          nickname: 'IT-08 MCP Plant',
          wateringIntervalDays: 3,
          lastWateredAt: null,
        },
      });
      const carePlan = parseToolJson<{ id: string; isDue: boolean }>(createCareResult);
      expect(carePlan.isDue).toBe(true);

      const dueTasksResult = await client.callTool({
        name: 'get_due_care_tasks',
        arguments: {},
      });
      const dueTasks = parseToolJson<PaginatedData<{ id: string }>>(dueTasksResult);
      expect(dueTasks.data.some((item) => item.id === carePlan.id)).toBe(true);

      const logCareResult = await client.callTool({
        name: 'log_care_action',
        arguments: {
          carePlanId: carePlan.id,
          actionType: 'WATER',
          note: 'Watered in IT-08 MCP test',
        },
      });
      const loggedCare = parseToolJson<{ carePlan: { isDue: boolean } }>(logCareResult);
      expect(loggedCare.carePlan.isDue).toBe(false);

      const orderResult = await client.callTool({
        name: 'place_cod_order_from_plan',
        arguments: {
          shoppingPlanId: createdPlan.id,
        },
      });
      const order = parseToolJson<{ id: string; paymentMethod: string; orderStatus: string }>(
        orderResult,
      );
      expect(order.paymentMethod).toBe('COD');
      expect(order.orderStatus).toBe('PENDING');
    } finally {
      await transport.close();
    }
  });

  it('should record exact mcp_tool names in PostgreSQL agent_audit_logs for mutating MCP tool calls', async () => {
    const auditRes = await fetchJson<ApiEnvelope<AuditLogItem[]>>(
      `${apiBaseUrl}/agent-tokens/audit-logs?tokenId=${patId}&limit=50`,
      { token: customerJwt },
    );
    expect(auditRes.status).toBe(200);

    const mcpTools = auditRes.body.data.map((item) => item.mcpTool);
    expect(mcpTools).toContain('create_shopping_plan');
    expect(mcpTools).toContain('create_care_plan');
    expect(mcpTools).toContain('log_care_action');
    expect(mcpTools).toContain('place_cod_order_from_plan');
  });

  it('should enforce Guest IP rate limit (30 req/min/IP -> 429) on mcp-server Streamable HTTP endpoint (test-plan.md §4.3)', async () => {
    const isolatedClient = new PlantShopApiClient(mcpConfig.apiBaseUrl, mcpConfig.frontendBaseUrl);
    const isolatedApp = createMcpExpressApp(mcpConfig, isolatedClient);

    let isolatedServer: Server | undefined;
    let isolatedUrl = '';

    await new Promise<void>((resolveListen, rejectListen) => {
      const server = isolatedApp.listen(0, '127.0.0.1', () => {
        isolatedServer = server;
        const address = server.address();
        if (!address || typeof address === 'string') {
          rejectListen(new Error('Failed to bind isolated mcp-server'));
          return;
        }
        isolatedUrl = `http://127.0.0.1:${address.port}/mcp`;
        resolveListen();
      });
      server.on('error', rejectListen);
    });

    try {
      const initializePayload = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'rate-limit-probe', version: '1.0.0' },
        },
      });

      for (let i = 0; i < 30; i++) {
        const res = await fetch(isolatedUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json, text/event-stream',
          },
          body: initializePayload,
        });
        expect(res.status).not.toBe(429);
        await res.body?.cancel();
      }

      const limitedRes = await fetch(isolatedUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
        },
        body: initializePayload,
      });
      expect(limitedRes.status).toBe(429);
      const limitedBody = (await limitedRes.json()) as { error?: { code?: string } };
      expect(limitedBody.error?.code).toBe('TOO_MANY_REQUESTS');
    } finally {
      if (isolatedServer) {
        await new Promise<void>((resolveClose) => {
          isolatedServer?.close(() => resolveClose());
        });
      }
    }
  });
});
