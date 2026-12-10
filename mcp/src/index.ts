#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { HttpDevDigestApi } from './api/http-client.js';
import { loadConfig } from './config.js';
import { SERVER_VERSION, createServer } from './server.js';

/**
 * Composition root + stdio entrypoint. stdout carries ONLY JSON-RPC — every
 * log line goes to stderr (`console.error`). No listener is opened.
 */
const log = (message: string) => console.error(message);

async function main(): Promise<void> {
  const config = loadConfig();
  const api = new HttpDevDigestApi({ baseUrl: config.apiUrl, timeoutMs: config.requestTimeoutMs });
  const server = createServer({ api, config, log });

  const transport = new StdioServerTransport();
  let closing = false;
  const shutdown = async (reason: string) => {
    if (closing) return;
    closing = true;
    log(`[devdigest-mcp] shutting down (${reason})`);
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.stdin.on('end', () => void shutdown('stdin closed'));

  await server.connect(transport);
  log(`[devdigest-mcp] v${SERVER_VERSION} ready on stdio · API ${config.apiUrl}`);
}

main().catch((err: unknown) => {
  log(`[devdigest-mcp] failed to start: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
