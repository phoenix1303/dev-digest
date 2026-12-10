/**
 * The ONLY place in mcp/ that reads `process.env`. Everything else receives a
 * parsed `McpConfig` from the composition root (`index.ts`).
 */

export interface McpConfig {
  /** DevDigest API base URL, without a trailing slash. */
  apiUrl: string;
  /** Upper bound for how long `run_agent_on_pr` waits for a run (ms). */
  waitTimeoutMs: number;
  /** Interval between `GET /runs/:id` polls while waiting (ms). */
  pollMs: number;
  /** Per-request HTTP timeout (ms). */
  requestTimeoutMs: number;
}

export const DEFAULT_API_URL = 'http://127.0.0.1:3001';
const DEFAULT_WAIT_TIMEOUT_MS = 300_000;
const DEFAULT_POLL_MS = 3_000;
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

type Env = Readonly<Record<string, string | undefined>>;

function readPositiveInt(env: Env, key: string, fallback: number): number {
  const raw = env[key]?.trim();
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${key} must be a positive integer (milliseconds), got '${raw}'.`);
  }
  return value;
}

function readApiUrl(env: Env, warn: (message: string) => void): string {
  const raw = env.DEVDIGEST_API_URL?.trim() || DEFAULT_API_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`DEVDIGEST_API_URL is not a valid URL: '${raw}'.`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`DEVDIGEST_API_URL must use http or https, got '${url.protocol}'.`);
  }
  if (!LOOPBACK_HOSTS.has(url.hostname)) {
    warn(
      `[devdigest-mcp] warning: DEVDIGEST_API_URL points at a non-loopback host (${url.hostname}). ` +
        'The DevDigest API is meant to be reached only from this machine.',
    );
  }
  return url.toString().replace(/\/+$/, '');
}

export function loadConfig(
  env: Env = process.env,
  warn: (message: string) => void = (message) => console.error(message),
): McpConfig {
  return {
    apiUrl: readApiUrl(env, warn),
    waitTimeoutMs: readPositiveInt(env, 'DEVDIGEST_MCP_WAIT_TIMEOUT_MS', DEFAULT_WAIT_TIMEOUT_MS),
    pollMs: readPositiveInt(env, 'DEVDIGEST_MCP_POLL_MS', DEFAULT_POLL_MS),
    requestTimeoutMs: readPositiveInt(
      env,
      'DEVDIGEST_MCP_REQUEST_TIMEOUT_MS',
      DEFAULT_REQUEST_TIMEOUT_MS,
    ),
  };
}
