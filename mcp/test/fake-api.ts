import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  ApiError,
  type ActiveRun,
  type Agent,
  type Convention,
  type DevDigestApi,
  type Finding,
  type PrRef,
  type Repo,
  type RunDetail,
  type RunSummary,
  type StartReviewResult,
} from '../src/api/types.js';
import { createServer } from '../src/server.js';
import type { ToolDeps } from '../src/tools/tool.js';

export const REPO: Repo = { id: 'repo-1', full_name: 'acme/payments-api' };
export const PR_ID = 'pr-482';
export const RUN_ID = '0b7d3f6e-1111-4222-8333-444455556666';

export const AGENTS: Agent[] = [
  { id: 'agent-gen', name: 'General Reviewer', description: 'General review', provider: 'openrouter', model: 'm1', enabled: true },
  { id: 'agent-sec', name: 'Security Reviewer', description: 'Finds security bugs', provider: 'openai', model: 'm2', enabled: true },
  { id: 'agent-off', name: 'Old Reviewer', description: 'disabled', provider: 'openai', model: 'm3', enabled: false },
];

export function finding(over: Partial<Finding> = {}): Finding {
  return {
    id: over.id ?? 'f1',
    severity: 'WARNING',
    category: 'bug',
    title: 'Something off',
    file: 'src/a.ts',
    start_line: 10,
    end_line: 12,
    rationale: 'Because.',
    suggestion: null,
    confidence: 0.8,
    dismissed_at: null,
    ...over,
  };
}

export function runDetail(over: Partial<RunDetail> = {}): RunDetail {
  return {
    run_id: RUN_ID,
    agent_id: 'agent-sec',
    agent_name: 'Security Reviewer',
    status: 'done',
    error: null,
    duration_ms: 52_000,
    cost_usd: 0.04,
    ran_at: '2026-12-05T14:02:10.000Z',
    score: 65,
    pr_id: PR_ID,
    review: {
      id: 'rev-1',
      run_id: RUN_ID,
      agent_name: 'Security Reviewer',
      verdict: 'request_changes',
      score: 65,
      findings: [
        finding({ id: 'f1', severity: 'SUGGESTION', title: 'Nit' }),
        finding({ id: 'f2', severity: 'CRITICAL', title: 'Live Stripe key committed', file: 'src/config.ts', start_line: 11 }),
      ],
    },
    ...over,
  };
}

export function runSummary(over: Partial<RunSummary> = {}): RunSummary {
  return {
    run_id: RUN_ID,
    agent_id: 'agent-sec',
    agent_name: 'Security Reviewer',
    status: 'done',
    error: null,
    duration_ms: 52_000,
    cost_usd: 0.04,
    ran_at: '2026-12-05T14:02:10.000Z',
    score: 65,
    ...over,
  };
}

export type Call = { method: keyof DevDigestApi; args: unknown[] };

/** In-memory DevDigestApi: configurable data + a call log. */
export class FakeDevDigestApi implements DevDigestApi {
  calls: Call[] = [];
  agents: Agent[] = AGENTS;
  repos: Repo[] = [REPO];
  /** PR numbers known before / after a sync. */
  knownPrs = new Set<number>([482]);
  prsAfterSync = new Set<number>();
  active: ActiveRun[] = [];
  runs: RunSummary[] = [];
  conventions: Convention[] = [];
  /** Successive GET /runs/:id answers (last one repeats); an Error is thrown. */
  runSequence: (RunDetail | Error)[] = [runDetail()];
  startResult: StartReviewResult = {
    pr_id: PR_ID,
    runs: [{ run_id: RUN_ID, agent_id: 'agent-sec', agent_name: 'Security Reviewer' }],
  };
  failWith: Partial<Record<keyof DevDigestApi, ApiError>> = {};

  private record(method: keyof DevDigestApi, ...args: unknown[]): void {
    this.calls.push({ method, args });
    const err = this.failWith[method];
    if (err) throw err;
  }

  called(method: keyof DevDigestApi): Call[] {
    return this.calls.filter((c) => c.method === method);
  }

  async listAgents(): Promise<Agent[]> {
    this.record('listAgents');
    return this.agents;
  }
  async listRepos(): Promise<Repo[]> {
    this.record('listRepos');
    return this.repos;
  }
  async getPullByNumber(repoId: string, prNumber: number): Promise<PrRef> {
    this.record('getPullByNumber', repoId, prNumber);
    if (!this.knownPrs.has(prNumber)) throw new ApiError('not_found', 'not found', { status: 404 });
    return { id: prNumber === 482 ? PR_ID : `pr-${prNumber}`, number: prNumber };
  }
  async syncPulls(repoId: string): Promise<void> {
    this.record('syncPulls', repoId);
    for (const n of this.prsAfterSync) this.knownPrs.add(n);
  }
  async activeRuns(prId: string): Promise<ActiveRun[]> {
    this.record('activeRuns', prId);
    return this.active;
  }
  async startReview(prId: string, agentId: string): Promise<StartReviewResult> {
    this.record('startReview', prId, agentId);
    return this.startResult;
  }
  async listRuns(prId: string): Promise<RunSummary[]> {
    this.record('listRuns', prId);
    return this.runs;
  }
  async getRun(runId: string): Promise<RunDetail> {
    this.record('getRun', runId);
    const next = this.runSequence.length > 1 ? this.runSequence.shift() : this.runSequence[0];
    if (!next) throw new ApiError('not_found', 'not found', { status: 404 });
    if (next instanceof Error) throw next;
    return { ...next, run_id: runId };
  }
  async listConventions(repoId: string): Promise<Convention[]> {
    this.record('listConventions', repoId);
    return this.conventions;
  }
}

/** Fake clock: `sleep` advances `now` instantly and records the delays. */
export function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      sleeps.push(ms);
      t += ms;
    },
    sleeps,
  };
}

/** createServer + SDK Client over an in-memory transport. */
export async function connect(api: DevDigestApi, over: Partial<ToolDeps> = {}) {
  const clock = fakeClock();
  const deps: ToolDeps = {
    api,
    config: { apiUrl: 'http://127.0.0.1:3001', waitTimeoutMs: 300_000, pollMs: 3_000 },
    sleep: clock.sleep,
    now: clock.now,
    log: () => {},
    ...over,
  };
  const server = createServer(deps);
  const client = new Client({ name: 'test', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const call = async (name: string, args: Record<string, unknown> = {}) =>
    (await client.callTool({ name, arguments: args })) as CallToolResult;
  return { client, server, call, clock, close: () => client.close() };
}

export function text(result: CallToolResult, index = 0): string {
  const block = result.content[index];
  if (!block || block.type !== 'text') throw new Error(`content[${index}] is not text`);
  return block.text;
}

/** Inner JSON of an `<untrusted source="…">…</untrusted>` block. */
export function untrustedJson(block: string, source: string): unknown {
  const prefix = `<untrusted source="${source}">\n`;
  const suffix = '\n</untrusted>';
  if (!block.startsWith(prefix) || !block.endsWith(suffix)) throw new Error(`not an untrusted ${source} block: ${block}`);
  return JSON.parse(block.slice(prefix.length, -suffix.length));
}
