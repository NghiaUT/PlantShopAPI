import request from 'supertest';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createMcpExpressApp } from './app';
import { PlantShopApiClient } from './client/plantshop-api.client';
import { McpEnvConfig } from './config/env';

describe('MCP Express App (T-407)', () => {
  const defaultEnv: McpEnvConfig = {
    apiBaseUrl: 'http://localhost:3000/api/v1',
    frontendBaseUrl: 'http://localhost:5173',
    mcpPort: 3001,
    guestRateLimitPerMinute: 30,
  };

  function createApp(guestRateLimitPerMinute = 30) {
    const env: McpEnvConfig = { ...defaultEnv, guestRateLimitPerMinute };
    const client = new PlantShopApiClient(env.apiBaseUrl, env.frontendBaseUrl);
    return createMcpExpressApp(env, client);
  }

  describe('GET /health', () => {
    it('should return HTTP 200 with ok status (FR-036)', async () => {
      const app = createApp();
      const response = await request(app).get('/health');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        status: 'ok',
        service: 'plantshop-mcp-server',
      });
    });
  });

  describe('/mcp Streamable HTTP', () => {
    it('should accept POST /mcp initialize and tools/list via StreamableHTTPServerTransport (ADR-017)', async () => {
      const app = createApp();

      const initRes = await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: 'jest-client', version: '1.0.0' },
          },
        });

      expect(initRes.status).toBe(200);
      expect(initRes.text).toContain('plantshop-mcp-server');

      const toolsRes = await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        });

      expect(toolsRes.status).toBe(200);
      expect(toolsRes.text).toContain('"jsonrpc":"2.0"');
    });

    it('should enforce Guest IP rate limit on unauthenticated /mcp requests and bypass with Authorization (NFR-016)', async () => {
      const app = createApp(1);

      const firstGuestRes = await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/list',
          params: {},
        });
      expect(firstGuestRes.status).toBe(200);

      const secondGuestRes = await request(app)
        .post('/mcp')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        });
      expect(secondGuestRes.status).toBe(429);
      expect(secondGuestRes.body).toMatchObject({
        error: {
          code: 'TOO_MANY_REQUESTS',
        },
      });

      const authedRes = await request(app)
        .post('/mcp')
        .set('Authorization', 'Bearer ps_pat_test_token')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({
          jsonrpc: '2.0',
          id: 3,
          method: 'tools/list',
          params: {},
        });
      expect(authedRes.status).toBe(200);
    });

    it('should route GET /mcp and DELETE /mcp through guestRateLimit and StreamableHTTPServerTransport', async () => {
      const app = createApp(10);

      const getRes = await request(app).get('/mcp').set('Accept', 'application/json');
      expect([405, 406]).toContain(getRes.status);

      const deleteRes = await request(app)
        .delete('/mcp')
        .set('Accept', 'application/json, text/event-stream');
      expect([200, 405]).toContain(deleteRes.status);
    });

    it('should return HTTP 500 JSON-RPC -32603 when transport.handleRequest throws before headers are sent', async () => {
      const app = createApp();
      const handleSpy = jest
        .spyOn(StreamableHTTPServerTransport.prototype, 'handleRequest')
        .mockRejectedValueOnce(new Error('transport failure'));

      try {
        const res = await request(app)
          .post('/mcp')
          .set('Accept', 'application/json, text/event-stream')
          .set('Content-Type', 'application/json')
          .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });

        expect(res.status).toBe(500);
        expect(res.body).toEqual({
          jsonrpc: '2.0',
          error: {
            code: -32603,
            message: 'Internal server error',
          },
          id: null,
        });
      } finally {
        handleSpy.mockRestore();
      }
    });

    it('should not attempt to send 500 JSON-RPC error when transport throws after headers are already sent', async () => {
      const app = createApp();
      const handleSpy = jest
        .spyOn(StreamableHTTPServerTransport.prototype, 'handleRequest')
        .mockImplementationOnce((_req, res) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
          return Promise.reject(new Error('post-send failure'));
        });

      try {
        const res = await request(app)
          .post('/mcp')
          .set('Accept', 'application/json, text/event-stream')
          .set('Content-Type', 'application/json')
          .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ ok: true });
      } finally {
        handleSpy.mockRestore();
      }
    });

    it('should forward Authorization and X-MCP-Tool headers through /mcp tools/call to PlantShopApiClient', async () => {
      const client = new PlantShopApiClient(defaultEnv.apiBaseUrl, defaultEnv.frontendBaseUrl);
      const requestSpy = jest
        .spyOn(client, 'request')
        .mockResolvedValueOnce([{ id: 'cat-1', name: 'Indoor' }]);
      const app = createMcpExpressApp(defaultEnv, client);

      try {
        const res = await request(app)
          .post('/mcp')
          .set('Authorization', 'Bearer ps_pat_forward_test')
          .set('Accept', 'application/json, text/event-stream')
          .set('Content-Type', 'application/json')
          .send({
            jsonrpc: '2.0',
            id: 3,
            method: 'tools/call',
            params: {
              name: 'list_categories',
              arguments: {},
            },
          });

        expect(res.status).toBe(200);
        expect(requestSpy).toHaveBeenCalledWith('GET', '/categories', {
          authorization: 'Bearer ps_pat_forward_test',
          mcpTool: 'list_categories',
        });
      } finally {
        requestSpy.mockRestore();
      }
    });

    it('should ignore whitespace-only Authorization header on /mcp and enforce Guest IP rate limit', async () => {
      const app = createApp(1);

      const firstRes = await request(app)
        .post('/mcp')
        .set('Authorization', '   ')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} });
      expect(firstRes.status).toBe(200);

      const secondRes = await request(app)
        .post('/mcp')
        .set('Authorization', '   ')
        .set('Accept', 'application/json, text/event-stream')
        .set('Content-Type', 'application/json')
        .send({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
      expect(secondRes.status).toBe(429);
      expect(secondRes.body).toMatchObject({
        error: {
          code: 'TOO_MANY_REQUESTS',
        },
      });
    });
  });
});
