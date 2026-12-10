import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/types.js';
import { apiDownMessage, rateLimitMessage, serverErrorMessage } from '../src/api/http-client.js';
import {
  FakeDevDigestApi,
  PR_ID,
  RUN_ID,
  connect,
  runDetail,
  runSummary,
  text,
  untrustedJson,
} from './fake-api.js';

let close: (() => Promise<void>) | undefined;
afterEach(async () => {
  await close?.();
  close = undefined;
});

async function setup(api = new FakeDevDigestApi(), over: Parameters<typeof connect>[1] = {}) {
  const conn = await connect(api, over);
  close = conn.close;
  return { api, ...conn };
}

describe('list_agents', () => {
  it('lists agents without system_prompt and suggests the next call', async () => {
    const { call } = await setup();
    const result = await call('list_agents');
    const body = JSON.parse(text(result));
    expect(body.agents).toHaveLength(3);
    expect(body.agents[0]).toEqual({
      id: 'agent-gen',
      name: 'General Reviewer',
      description: 'General review',
      provider: 'openrouter',
      model: 'm1',
      enabled: true,
    });
    expect(body.next).toBe('run_agent_on_pr(repo, pr, agent=<id or name>)');
    expect(text(result)).not.toContain('system_prompt');
  });

  it('include_disabled=false hides disabled agents; empty list → hint', async () => {
    const { call, api } = await setup();
    expect(JSON.parse(text(await call('list_agents', { include_disabled: false }))).agents).toHaveLength(2);
    api.agents = [];
    expect(JSON.parse(text(await call('list_agents')))).toEqual({
      agents: [],
      hint: 'No agents configured. Create one in the DevDigest studio → Agents.',
    });
  });

  it('API down → isError with the lead-forward message', async () => {
    const api = new FakeDevDigestApi();
    api.failWith.listAgents = new ApiError('unreachable', apiDownMessage('http://127.0.0.1:3001'));
    const { call } = await setup(api);
    const result = await call('list_agents');
    expect(result.isError).toBe(true);
    expect(text(result)).toBe(
      'DevDigest API not reachable at http://127.0.0.1:3001 — start it with ./scripts/dev.sh (or set DEVDIGEST_API_URL).',
    );
  });
});

describe('run_agent_on_pr', () => {
  const args = { repo: 'acme/payments-api', pr: 482, agent: 'Security Reviewer' };

  it('happy path: resolves repo → PR → agent, POSTs {agentId}, polls, returns verdict + findings', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [runDetail({ status: 'running', review: null }), runDetail()];
    const { call } = await setup(api);
    const result = await call('run_agent_on_pr', args);

    expect(result.isError).toBeFalsy();
    expect(api.called('startReview')).toEqual([{ method: 'startReview', args: [PR_ID, 'agent-sec'] }]);
    expect(JSON.parse(text(result, 0))).toEqual({
      status: 'done',
      run_id: RUN_ID,
      pr: 'acme/payments-api#482',
      agent: 'Security Reviewer',
      verdict: 'request_changes',
      score: 65,
      counts: { CRITICAL: 1, WARNING: 0, SUGGESTION: 1 },
      note: 'showing 2 of 2 · cost $0.04 · 52s',
    });
    const items = untrustedJson(text(result, 1), 'devdigest:findings') as { title: string }[];
    expect(items[0]?.title).toBe('Live Stripe key committed');
  });

  it('attaches to an active run of the same agent instead of POSTing', async () => {
    const api = new FakeDevDigestApi();
    api.active = [{ run_id: RUN_ID, agent_id: 'agent-sec', agent_name: 'Security Reviewer', ran_at: '2026-12-05T14:02:10Z' }];
    const { call } = await setup(api);
    const result = await call('run_agent_on_pr', args);
    expect(api.called('startReview')).toHaveLength(0);
    expect(JSON.parse(text(result, 0)).note).toMatch(/ · attached to the run already in progress \(started \d\d:\d\d:\d\d\)$/);
  });

  it('an active run of ANOTHER agent does not prevent a new run', async () => {
    const api = new FakeDevDigestApi();
    api.active = [{ run_id: 'other', agent_id: 'agent-gen', agent_name: 'General Reviewer', ran_at: null }];
    const { call } = await setup(api);
    await call('run_agent_on_pr', args);
    expect(api.called('startReview')).toHaveLength(1);
  });

  it('wait ends → {status:"running", run_id, hint}; the run is not cancelled', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [runDetail({ status: 'running', review: null })];
    const { call, clock } = await setup(api);
    const result = await call('run_agent_on_pr', { ...args, wait_seconds: 10 });
    expect(JSON.parse(text(result))).toEqual({
      status: 'running',
      run_id: RUN_ID,
      hint: `Review still running (not cancelled). Call get_findings(run_id="${RUN_ID}") later.`,
    });
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBe(10_000);
    const methods = new Set(api.calls.map((c) => c.method));
    expect([...methods].every((m) => ['listRepos', 'getPullByNumber', 'listAgents', 'activeRuns', 'startReview', 'getRun'].includes(m))).toBe(true);
  });

  it('wait is capped by DEVDIGEST_MCP_WAIT_TIMEOUT_MS', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [runDetail({ status: 'running', review: null })];
    const { call, clock } = await setup(api, {
      config: { apiUrl: 'http://127.0.0.1:3001', waitTimeoutMs: 6_000, pollMs: 3_000 },
    });
    await call('run_agent_on_pr', { ...args, wait_seconds: 300 });
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBe(6_000);
  });

  it('failed run → isError with wrapped error and a next step', async () => {
    const api = new FakeDevDigestApi();
    api.runSequence = [runDetail({ status: 'failed', error: 'No OPENAI key configured', review: null })];
    const { call } = await setup(api);
    const result = await call('run_agent_on_pr', args);
    expect(result.isError).toBe(true);
    expect(text(result)).toBe(
      'Review failed: <untrusted source="devdigest:run-error">\nNo OPENAI key configured\n</untrusted> ' +
        'Add the provider key in DevDigest → Settings, then call run_agent_on_pr again.',
    );
  });

  it('lead-forward errors: bad repo, not imported, PR missing, agent missing/ambiguous, 429, 500', async () => {
    const api = new FakeDevDigestApi();
    const { call } = await setup(api);
    const err = async (a: Record<string, unknown>) => {
      const r = await call('run_agent_on_pr', a);
      expect(r.isError).toBe(true);
      return text(r);
    };

    expect(await err({ ...args, repo: 'not a repo' })).toContain("repo must be 'owner/name', e.g. acme/payments-api.");
    expect(await err({ ...args, repo: 'foo/bar' })).toBe(
      "Repo 'foo/bar' is not imported in DevDigest. Imported: acme/payments-api. Add it in the studio (http://localhost:3000).",
    );
    expect(await err({ ...args, pr: 999 })).toBe(
      'PR #999 not found in acme/payments-api. Check the number; new PRs need a GitHub token in Settings.',
    );
    expect(await err({ ...args, agent: 'secu' })).toBe(
      "Agent 'secu' not found — call list_agents for a valid id or exact name.",
    );
    api.agents = [...api.agents, { ...api.agents[1]!, id: 'agent-sec-2' }];
    expect(await err(args)).toBe(
      "Agent name 'Security Reviewer' matches 2 agents (ids: agent-sec, agent-sec-2) — pass the id.",
    );
    api.agents = api.agents.slice(0, 3);

    api.failWith.startReview = new ApiError('rate_limited', rateLimitMessage(23), { status: 429, retryAfterSec: 23 });
    expect(await err(args)).toBe('DevDigest rate limit (10 reviews/min). Retry in 23 s.');
    delete api.failWith.startReview;

    api.failWith.listRepos = new ApiError('server', serverErrorMessage(500), { status: 500 });
    expect(await err(args)).toBe(
      'DevDigest API error 500. Check the API log; on a fresh DB run cd server && pnpm db:migrate && pnpm db:seed.',
    );
    expect(api.called('startReview')).toHaveLength(1); // only the 429 attempt reached the POST
  });
});

describe('get_findings', () => {
  it('by run_id → same shape as a finished run_agent_on_pr', async () => {
    const api = new FakeDevDigestApi();
    const { call } = await setup(api);
    const result = await call('get_findings', { run_id: RUN_ID });
    expect(JSON.parse(text(result, 0))).toMatchObject({ status: 'done', run_id: RUN_ID, verdict: 'request_changes' });
    expect(api.called('startReview')).toHaveLength(0);
  });

  it('unknown run_id → lead-forward error', async () => {
    const api = new FakeDevDigestApi();
    api.failWith.getRun = new ApiError('not_found', 'nf', { status: 404 });
    const { call } = await setup(api);
    const result = await call('get_findings', { run_id: RUN_ID });
    expect(text(result)).toBe(`Run '${RUN_ID}' not found — call get_findings(repo, pr) to see the latest run.`);
  });

  it('by repo + pr → newest done run, with a note about a newer running run', async () => {
    const api = new FakeDevDigestApi();
    const doneId = '11111111-1111-4111-8111-111111111111';
    api.runs = [
      runSummary({ run_id: 'newer', status: 'running', agent_name: 'General Reviewer', ran_at: '2026-12-05T15:00:00Z' }),
      runSummary({ run_id: doneId, status: 'done', ran_at: '2026-12-05T14:00:00Z' }),
    ];
    const { call } = await setup(api);
    const summary = JSON.parse(text(await call('get_findings', { repo: 'acme/payments-api', pr: 482 }), 0));
    expect(summary.run_id).toBe(doneId);
    expect(summary.pr).toBe('acme/payments-api#482');
    expect(summary.note).toContain('a newer run (General Reviewer) is still running: run_id newer');
    expect(api.called('getRun')[0]?.args).toEqual([doneId]);
  });

  it('agent filter narrows the runs', async () => {
    const api = new FakeDevDigestApi();
    api.runs = [
      runSummary({ run_id: 'gen', agent_id: 'agent-gen', status: 'done', ran_at: '2026-12-05T15:00:00Z' }),
      runSummary({ run_id: 'sec', agent_id: 'agent-sec', status: 'done', ran_at: '2026-12-05T14:00:00Z' }),
    ];
    const { call } = await setup(api);
    await call('get_findings', { repo: 'acme/payments-api', pr: 482, agent: 'security reviewer' });
    expect(api.called('getRun')[0]?.args).toEqual(['sec']);
  });

  it('no done run → returns the newest run state (running / failed)', async () => {
    const api = new FakeDevDigestApi();
    api.runs = [runSummary({ run_id: 'r-run', status: 'running' })];
    api.runSequence = [runDetail({ status: 'running', review: null })];
    const { call } = await setup(api);
    expect(JSON.parse(text(await call('get_findings', { repo: 'acme/payments-api', pr: 482 }))).status).toBe('running');

    api.runSequence = [runDetail({ status: 'failed', error: 'boom', review: null })];
    const failed = await call('get_findings', { repo: 'acme/payments-api', pr: 482 });
    expect(failed.isError).toBe(true);
    expect(text(failed)).toContain('<untrusted source="devdigest:run-error">\nboom\n</untrusted>');
  });

  it('no runs → points to run_agent_on_pr; missing args → asks for run_id or repo+pr', async () => {
    const { call } = await setup();
    expect(text(await call('get_findings', { repo: 'acme/payments-api', pr: 482 }))).toBe(
      'No review runs for acme/payments-api#482 yet — call run_agent_on_pr.',
    );
    expect(text(await call('get_findings', {}))).toBe('Pass run_id, or repo and pr.');
    expect(text(await call('get_findings', { repo: 'acme/payments-api' }))).toBe('Pass run_id, or repo and pr.');
  });
});

describe('get_conventions', () => {
  it('defaults to accepted with limit 20, wrapped as untrusted', async () => {
    const api = new FakeDevDigestApi();
    api.conventions = Array.from({ length: 25 }, (_, i) => ({
      id: `c${i}`,
      rule: `Rule ${i}`,
      evidence_path: 'src/x.ts',
      evidence_snippet: 'x',
      confidence: 0.5,
      status: i === 0 ? 'pending' : 'accepted',
    }));
    const { call } = await setup(api);
    const result = await call('get_conventions', { repo: 'acme/payments-api' });
    expect(JSON.parse(text(result, 0))).toEqual({
      repo: 'acme/payments-api',
      status: 'accepted',
      total: 24,
      shown: 20,
      note: 'showing 20 of 24 — raise limit (max 100) for more',
    });
    expect(untrustedJson(text(result, 1), 'devdigest:conventions')).toHaveLength(20);
  });

  it('not imported → lead-forward error', async () => {
    const { call } = await setup();
    const result = await call('get_conventions', { repo: 'foo/bar' });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain("Repo 'foo/bar' is not imported in DevDigest.");
  });
});

describe('get_blast_radius', () => {
  it('always isError "not implemented yet" and calls no API', async () => {
    const api = new FakeDevDigestApi();
    const { call } = await setup(api);
    const result = await call('get_blast_radius', { repo: 'acme/payments-api', pr: 482 });
    expect(result.isError).toBe(true);
    expect(text(result)).toBe(
      'get_blast_radius is not implemented yet — it will be implemented later (homework). Use get_findings for now.',
    );
    expect(api.calls).toHaveLength(0);
  });
});
