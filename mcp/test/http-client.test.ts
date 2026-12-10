import { describe, expect, it } from 'vitest';
import { HttpDevDigestApi } from '../src/api/http-client.js';
import { ApiError } from '../src/api/types.js';

const BASE = 'http://127.0.0.1:3001';

type Recorded = { method: string; path: string; body: unknown; headers: Record<string, string> };

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
}

function stubFetch(respond: (method: string, path: string) => Response | Promise<Response>) {
  const calls: Recorded[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? 'GET';
    const headers = Object.fromEntries(new Headers(init?.headers).entries());
    calls.push({
      method,
      path: url.pathname,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      headers,
    });
    return respond(method, url.pathname);
  }) as typeof fetch;
  return { calls, fetchImpl };
}

function client(fetchImpl: typeof fetch) {
  return new HttpDevDigestApi({ baseUrl: BASE, timeoutMs: 1_000, fetch: fetchImpl });
}

async function apiError(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof ApiError) return err;
    throw err;
  }
  throw new Error('expected an ApiError');
}

const RUN = {
  run_id: 'r1',
  agent_id: 'a1',
  agent_name: 'Sec',
  status: 'done',
  error: null,
  duration_ms: 1,
  cost_usd: 0.01,
  ran_at: null,
  score: 90,
  pr_id: 'p1',
  review: null,
};

/** A valid body for each allowlisted route, so the allowlist test exercises real parsing. */
function validBody(method: string, path: string): unknown {
  if (method === 'POST') return { pr_id: 'p1', runs: [{ run_id: 'r1', agent_id: 'a1', agent_name: 'Sec' }], reviews: [] };
  if (path === '/agents') return [];
  if (path === '/repos') return [];
  if (/^\/repos\/[^/]+\/pulls\/\d+$/.test(path)) return { id: 'p1', number: 7 };
  if (/^\/repos\/[^/]+\/pulls$/.test(path)) return [];
  if (/^\/pulls\/[^/]+\/runs\/active$/.test(path)) return [];
  if (/^\/pulls\/[^/]+\/runs$/.test(path)) return [];
  if (/^\/runs\/[^/]+$/.test(path)) return RUN;
  if (/^\/repos\/[^/]+\/conventions$/.test(path)) return [];
  throw new Error(`unexpected route ${method} ${path}`);
}

describe('HttpDevDigestApi', () => {
  it('maps a refused connection to unreachable with the lead-forward API-down message', async () => {
    const fetchImpl = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    const err = await apiError(client(fetchImpl).listAgents());
    expect(err.kind).toBe('unreachable');
    expect(err.message).toBe(
      'DevDigest API not reachable at http://127.0.0.1:3001 — start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL).',
    );
  });

  it('maps a 404 error envelope to not_found', async () => {
    const { fetchImpl } = stubFetch(() =>
      json({ error: { code: 'not_found', message: 'Run not found' } }, { status: 404 }),
    );
    const err = await apiError(client(fetchImpl).getRun('r1'));
    expect(err.kind).toBe('not_found');
    expect(err.details).toMatchObject({ status: 404, code: 'not_found' });
  });

  it('maps a 429 to rate_limited with retryAfterSec from Retry-After', async () => {
    const { fetchImpl } = stubFetch(() =>
      json({ error: { code: 'internal_error', message: 'Rate limit exceeded' } }, { status: 429, headers: { 'retry-after': '23' } }),
    );
    const err = await apiError(client(fetchImpl).startReview('p1', 'a1'));
    expect(err.kind).toBe('rate_limited');
    expect(err.retryAfterSec).toBe(23);
    expect(err.message).toBe('DevDigest rate limit (10 reviews/min). Retry in 23 s.');
  });

  it('maps a 500 to server with the fresh-DB hint', async () => {
    const { fetchImpl } = stubFetch(() => json({ error: { code: 'internal_error', message: 'Internal error' } }, { status: 500 }));
    const err = await apiError(client(fetchImpl).listRepos());
    expect(err.kind).toBe('server');
    expect(err.message).toBe(
      'DevDigest API error 500. Check the API log; on a fresh DB run cd server && pnpm db:migrate && pnpm db:seed.',
    );
  });

  it('maps a 422 to validation', async () => {
    const { fetchImpl } = stubFetch(() => json({ error: { code: 'validation_error' } }, { status: 422 }));
    const err = await apiError(client(fetchImpl).getRun('not-a-uuid'));
    expect(err.kind).toBe('validation');
  });

  it('maps malformed JSON and schema mismatches to server', async () => {
    const malformed = stubFetch(() => new Response('<html>not json', { status: 200 }));
    expect((await apiError(client(malformed.fetchImpl).listAgents())).kind).toBe('server');

    const mismatch = stubFetch(() => json([{ id: 1 }]));
    expect((await apiError(client(mismatch.fetchImpl).listAgents())).kind).toBe('server');
  });

  it('strips fields mcp/ must never echo (clone_path, system_prompt)', async () => {
    const repos = stubFetch(() => json([{ id: 'r', full_name: 'a/b', clone_path: '/home/me/secret', owner: 'a' }]));
    expect(await client(repos.fetchImpl).listRepos()).toEqual([{ id: 'r', full_name: 'a/b' }]);

    const agents = stubFetch(() =>
      json([{ id: 'a', name: 'n', description: 'd', provider: 'openai', model: 'm', enabled: true, system_prompt: 'SECRET' }]),
    );
    const [agent] = await client(agents.fetchImpl).listAgents();
    expect(agent).not.toHaveProperty('system_prompt');
  });

  it('sends no Origin header and encodes path segments', async () => {
    const { calls, fetchImpl } = stubFetch((m, p) => json(validBody(m, p)));
    await client(fetchImpl).getRun('../settings');
    expect(calls[0]?.path).toBe('/runs/..%2Fsettings');
    expect(calls[0]?.headers).not.toHaveProperty('origin');
  });

  it('allowlist (§A.7): the port reaches exactly 9 routes; the only non-GET is POST /pulls/:id/review {agentId}', async () => {
    const { calls, fetchImpl } = stubFetch((m, p) => json(validBody(m, p)));
    const api = client(fetchImpl);

    // The class exposes exactly the 9 port methods — no generic request().
    const methods = Object.getOwnPropertyNames(HttpDevDigestApi.prototype).filter((n) => n !== 'constructor');
    expect(methods.sort()).toEqual(
      [
        'activeRuns',
        'getPullByNumber',
        'getRun',
        'listAgents',
        'listConventions',
        'listRepos',
        'listRuns',
        'startReview',
        'syncPulls',
      ].sort(),
    );

    await api.listAgents();
    await api.listRepos();
    await api.getPullByNumber('repo-1', 7);
    await api.syncPulls('repo-1');
    await api.activeRuns('pr-1');
    await api.startReview('pr-1', 'agent-1');
    await api.listRuns('pr-1');
    await api.getRun('run-1');
    await api.listConventions('repo-1');

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'GET /agents',
      'GET /repos',
      'GET /repos/repo-1/pulls/7',
      'GET /repos/repo-1/pulls',
      'GET /pulls/pr-1/runs/active',
      'POST /pulls/pr-1/review',
      'GET /pulls/pr-1/runs',
      'GET /runs/run-1',
      'GET /repos/repo-1/conventions',
    ]);
    const nonGet = calls.filter((c) => c.method !== 'GET');
    expect(nonGet).toHaveLength(1);
    expect(nonGet[0]?.body).toEqual({ agentId: 'agent-1' });
    expect(nonGet[0]?.body).not.toHaveProperty('all');
    expect(calls.some((c) => c.path.startsWith('/settings') || c.path.startsWith('/providers'))).toBe(false);
  });
});
