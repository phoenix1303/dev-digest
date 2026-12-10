import { z } from 'zod';
import {
  ActiveRunSchema,
  AgentSchema,
  ApiError,
  ConventionSchema,
  PrRefSchema,
  RepoSchema,
  RunDetailSchema,
  RunSummarySchema,
  StartReviewResultSchema,
  type ActiveRun,
  type Agent,
  type Convention,
  type DevDigestApi,
  type PrRef,
  type Repo,
  type RunDetail,
  type RunSummary,
  type StartReviewResult,
} from './types.js';

/**
 * ADAPTER — `DevDigestApi` over HTTP (`fetch` + per-request timeout).
 *
 * Every response is parsed with its zod schema at this boundary; every failure
 * becomes a typed `ApiError` whose message tells the model what to do next.
 * The low-level `send` is a module function, not a method, so the class
 * exposes exactly the 9 allowlisted port methods and nothing generic.
 */

export interface HttpClientOptions {
  baseUrl: string;
  timeoutMs: number;
  /** Injected for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
}

type Method = 'GET' | 'POST';

const DEFAULT_RETRY_AFTER_SEC = 60;

const ErrorEnvelope = z.object({
  error: z.object({ code: z.string().optional(), message: z.string().optional() }),
});

export function apiDownMessage(baseUrl: string): string {
  return `DevDigest API not reachable at ${baseUrl} — start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL).`;
}

export function rateLimitMessage(retryAfterSec: number): string {
  return `DevDigest rate limit (10 reviews/min). Retry in ${retryAfterSec} s.`;
}

export function serverErrorMessage(status: number): string {
  return `DevDigest API error ${status}. Check the API log; on a fresh DB run cd server && pnpm db:migrate && pnpm db:seed.`;
}

function seg(value: string | number): string {
  return encodeURIComponent(String(value));
}

function parseRetryAfter(headers: Headers): number {
  for (const name of ['retry-after', 'x-ratelimit-reset']) {
    const raw = headers.get(name);
    if (raw === null) continue;
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.max(1, Math.ceil(seconds));
    const date = Date.parse(raw);
    if (!Number.isNaN(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1000));
  }
  return DEFAULT_RETRY_AFTER_SEC;
}

async function readErrorCode(res: Response): Promise<string | undefined> {
  try {
    const parsed = ErrorEnvelope.safeParse(await res.json());
    return parsed.success ? parsed.data.error.code : undefined;
  } catch {
    return undefined;
  }
}

async function send<T>(
  opts: HttpClientOptions,
  method: Method,
  path: string,
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  body?: unknown,
): Promise<T> {
  const doFetch = opts.fetch ?? fetch;
  const label = `${method} ${path}`;
  let res: Response;
  try {
    res = await doFetch(`${opts.baseUrl}${path}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
  } catch {
    // Connection refused, DNS failure or timeout — all mean "API not usable now".
    throw new ApiError('unreachable', apiDownMessage(opts.baseUrl));
  }

  if (!res.ok) {
    const code = await readErrorCode(res);
    const status = res.status;
    if (status === 404) {
      throw new ApiError('not_found', `DevDigest API: not found (${label}).`, { status, ...(code ? { code } : {}) });
    }
    if (status === 429) {
      const retryAfterSec = parseRetryAfter(res.headers);
      throw new ApiError('rate_limited', rateLimitMessage(retryAfterSec), { status, retryAfterSec });
    }
    if (status === 400 || status === 422) {
      throw new ApiError('validation', `DevDigest API rejected the request (${label}, ${code ?? status}).`, {
        status,
        ...(code ? { code } : {}),
      });
    }
    if (status >= 500) {
      throw new ApiError('server', serverErrorMessage(status), { status, ...(code ? { code } : {}) });
    }
    throw new ApiError(
      'server',
      `DevDigest API error ${status}${code ? ` (${code})` : ''} on ${label}. Check DEVDIGEST_API_URL and the API log.`,
      { status, ...(code ? { code } : {}) },
    );
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError('server', unexpectedResponse(label));
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiError('server', unexpectedResponse(label));
  return parsed.data;
}

function unexpectedResponse(label: string): string {
  return `DevDigest API returned an unexpected response for ${label}. Check that DEVDIGEST_API_URL points at the DevDigest API and that the API and mcp/ are up to date.`;
}

export class HttpDevDigestApi implements DevDigestApi {
  constructor(private readonly opts: HttpClientOptions) {}

  listAgents(): Promise<Agent[]> {
    return send(this.opts, 'GET', '/agents', z.array(AgentSchema));
  }

  listRepos(): Promise<Repo[]> {
    return send(this.opts, 'GET', '/repos', z.array(RepoSchema));
  }

  getPullByNumber(repoId: string, prNumber: number): Promise<PrRef> {
    return send(this.opts, 'GET', `/repos/${seg(repoId)}/pulls/${seg(prNumber)}`, PrRefSchema);
  }

  async syncPulls(repoId: string): Promise<void> {
    await send(this.opts, 'GET', `/repos/${seg(repoId)}/pulls`, z.array(PrRefSchema));
  }

  activeRuns(prId: string): Promise<ActiveRun[]> {
    return send(this.opts, 'GET', `/pulls/${seg(prId)}/runs/active`, z.array(ActiveRunSchema));
  }

  startReview(prId: string, agentId: string): Promise<StartReviewResult> {
    return send(this.opts, 'POST', `/pulls/${seg(prId)}/review`, StartReviewResultSchema, { agentId });
  }

  listRuns(prId: string): Promise<RunSummary[]> {
    return send(this.opts, 'GET', `/pulls/${seg(prId)}/runs`, z.array(RunSummarySchema));
  }

  getRun(runId: string): Promise<RunDetail> {
    return send(this.opts, 'GET', `/runs/${seg(runId)}`, RunDetailSchema);
  }

  listConventions(repoId: string): Promise<Convention[]> {
    return send(this.opts, 'GET', `/repos/${seg(repoId)}/conventions`, z.array(ConventionSchema));
  }
}
