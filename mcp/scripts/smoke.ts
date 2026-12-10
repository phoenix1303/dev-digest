/**
 * Smoke test over real stdio (needs the DevDigest API running).
 *
 *   cd mcp && npm run smoke        # builds, then runs this file with node
 *
 * Spawns `node dist/index.js` exactly like Claude Code / Inspector do, connects
 * the SDK Client, checks tools/list, calls list_agents and
 * get_conventions("acme/payments-api"), and fails if anything other than
 * JSON-RPC appeared on stdout (the SDK reports such lines via onerror).
 *
 * Runs under Node's built-in type stripping (Node >= 22.18) — keep the syntax
 * erasable (no enums, no parameter properties).
 */
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const EXPECTED_TOOLS = ['get_blast_radius', 'get_conventions', 'get_findings', 'list_agents', 'run_agent_on_pr'];
const SMOKE_REPO = 'acme/payments-api';

const entry = fileURLToPath(new URL('../dist/index.js', import.meta.url));
const protocolErrors: string[] = [];
const failures: string[] = [];

function firstText(result: CallToolResult): string {
  const block = result.content[0];
  return block && block.type === 'text' ? block.text : '';
}

const transport = new StdioClientTransport({ command: process.execPath, args: [entry], stderr: 'inherit' });
transport.onerror = (err) => protocolErrors.push(err.message);
const client = new Client({ name: 'devdigest-mcp-smoke', version: '0.0.0' });
client.onerror = (err) => protocolErrors.push(err.message);

try {
  await client.connect(transport);

  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  if (JSON.stringify(names) !== JSON.stringify(EXPECTED_TOOLS)) {
    failures.push(`tools/list returned ${names.join(', ')}`);
  }

  for (const [name, args] of [
    ['list_agents', {}],
    ['get_conventions', { repo: SMOKE_REPO }],
  ] as const) {
    const result = (await client.callTool({ name, arguments: args })) as CallToolResult;
    const body = firstText(result);
    if (result.isError) {
      failures.push(`${name}: ${body}`);
      continue;
    }
    JSON.parse(body); // content[0] must be JSON
    process.stderr.write(`ok  ${name}: ${body.slice(0, 160)}\n`);
  }
} catch (err) {
  failures.push(err instanceof Error ? err.message : String(err));
} finally {
  await client.close().catch(() => undefined);
}

if (protocolErrors.length > 0) failures.push(`non-protocol output on stdout: ${protocolErrors.join(' | ')}`);

if (failures.length > 0) {
  process.stderr.write(`SMOKE FAILED\n- ${failures.join('\n- ')}\n`);
  process.exit(1);
}
process.stderr.write('SMOKE OK\n');
