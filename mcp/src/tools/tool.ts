import { z, type ZodRawShape } from 'zod';
import type { RequestHandlerExtra } from '@modelcontextprotocol/sdk/shared/protocol.js';
import type {
  CallToolResult,
  ServerNotification,
  ServerRequest,
  ToolAnnotations,
} from '@modelcontextprotocol/sdk/types.js';
import { ApiError, type DevDigestApi } from '../api/types.js';
import type { McpConfig } from '../config.js';
import { ToolError, toolError } from '../format.js';
import { BAD_REPO_MESSAGE, REPO_PATTERN } from '../resolve.js';

/** What every tool handler may use — injected by `createServer(deps)`. */
export interface ToolDeps {
  api: DevDigestApi;
  config: Pick<McpConfig, 'apiUrl' | 'waitTimeoutMs' | 'pollMs'>;
  /** Injected in tests (fake clock); defaults to real timers. */
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  now?: () => number;
  /** stderr logger; stdout belongs to the MCP protocol. */
  log?: (message: string) => void;
}

export type ToolExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

export interface ToolDefinition<S extends ZodRawShape> {
  name: string;
  description: string;
  /** Flat scalar zod shape (Appendix A: no nested objects, no root oneOf/anyOf). */
  inputSchema: S;
  annotations: ToolAnnotations;
  handler: (deps: ToolDeps) => (args: z.infer<z.ZodObject<S>>, extra: ToolExtra) => Promise<CallToolResult>;
}

export function defineTool<S extends ZodRawShape>(def: ToolDefinition<S>): ToolDefinition<S> {
  return def;
}

// ---- Shared input fields (descriptions are part of the Appendix A contract) ----

export const repoField = (description: string) =>
  z.string().regex(REPO_PATTERN, { message: BAD_REPO_MESSAGE }).describe(description);

export const prField = (description: string) => z.number().int().min(1).describe(description);

export const limitField = (description?: string) => {
  const field = z.number().int().min(1).max(100).default(20);
  return description === undefined ? field : field.describe(description);
};

export const responseFormatField = () => z.enum(['concise', 'detailed']).default('concise');

/** Run a handler body; ToolError/ApiError become a lead-forward isError result. */
export async function guard(deps: ToolDeps, body: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await body();
  } catch (err) {
    if (err instanceof ToolError || err instanceof ApiError) return toolError(err.message);
    const log = deps.log ?? ((message: string) => console.error(message));
    log(`[devdigest-mcp] unexpected error: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`);
    return toolError('Unexpected devdigest-mcp error — check the MCP server log (stderr), then retry.');
  }
}
