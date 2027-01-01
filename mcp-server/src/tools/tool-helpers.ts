import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { ApiRequestContext, PlantShopApiError } from '../client/plantshop-api.client';

export interface McpRequestExtra {
  authInfo?: AuthInfo;
}

export type ZodShape = Record<string, z.ZodTypeAny>;

/**
 * Registers an MCP tool with strict `zod` shape inference while avoiding
 * TypeScript excessive type-instantiation on `@modelcontextprotocol/sdk` `zod-compat` unions.
 */
export function registerMcpTool<TShape extends ZodShape = Record<string, never>>(
  server: McpServer,
  name: string,
  config: {
    title?: string;
    description?: string;
    inputSchema?: TShape;
    annotations?: ToolAnnotations;
  },
  cb: (
    args: TShape extends Record<string, never>
      ? Record<string, never>
      : z.infer<z.ZodObject<TShape>>,
    extra: McpRequestExtra,
  ) => Promise<CallToolResult> | CallToolResult,
): void {
  type RegisterConfig = Parameters<McpServer['registerTool']>[1];
  type RegisterCallback = Parameters<McpServer['registerTool']>[2];

  const wrappedCb = (...callArgs: unknown[]): Promise<CallToolResult> | CallToolResult => {
    if (config.inputSchema) {
      const [args, extra] = callArgs as [z.infer<z.ZodObject<TShape>>, McpRequestExtra];
      return cb(
        args as TShape extends Record<string, never>
          ? Record<string, never>
          : z.infer<z.ZodObject<TShape>>,
        extra,
      );
    }
    const [extra] = callArgs as [McpRequestExtra];
    return cb(
      {} as TShape extends Record<string, never>
        ? Record<string, never>
        : z.infer<z.ZodObject<TShape>>,
      extra,
    );
  };

  server.registerTool(
    name,
    config as unknown as RegisterConfig,
    wrappedCb as unknown as RegisterCallback,
  );
}

/**
 * Builds the `ApiRequestContext` forwarded to `PlantShopApiClient` (`FR-036`, `ADR-017`).
 */
export function buildApiContext(mcpTool: string, extra?: McpRequestExtra): ApiRequestContext {
  const rawToken = extra?.authInfo?.token?.trim();
  return {
    authorization: rawToken && rawToken.length > 0 ? rawToken : undefined,
    mcpTool,
  };
}

/**
 * Formats a successful REST payload into a MCP `CallToolResult`.
 */
export function formatToolSuccess(data: unknown): CallToolResult {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

/**
 * Formats an error (including `PlantShopApiError` guidance) into a MCP `CallToolResult` with `isError: true`.
 */
export function formatToolError(error: unknown): CallToolResult {
  const message =
    error instanceof PlantShopApiError
      ? error.guidance
      : error instanceof Error
        ? error.message
        : 'Unexpected MCP tool error';

  return {
    isError: true,
    content: [
      {
        type: 'text',
        text: message,
      },
    ],
  };
}

/**
 * Executes an async MCP tool action with context forwarding and standardized success/error formatting.
 */
export async function runApiTool(
  mcpTool: string,
  extra: McpRequestExtra | undefined,
  action: (context: ApiRequestContext) => Promise<unknown>,
): Promise<CallToolResult> {
  try {
    const context = buildApiContext(mcpTool, extra);
    const data = await action(context);
    return formatToolSuccess(data);
  } catch (error) {
    return formatToolError(error);
  }
}
