import { z } from 'zod';

/**
 * PORT — everything devdigest-mcp may ask the DevDigest API.
 *
 * This interface IS the permission boundary (plan Appendix A §A.7): exactly
 * these 9 calls, no generic `request()`, no PUT/PATCH/DELETE, nothing under
 * `/settings` or `/providers`. Tool annotations are only hints to the client;
 * this allowlist is what really limits the MCP server. `startReview` is the
 * only call with a side effect that costs money (it starts one paid run).
 *
 * Response schemas below are deliberately minimal subsets of the server
 * contracts (`server/src/vendor/shared/contracts/*`) — mcp/ never imports
 * them. `z.object` strips unknown keys, so fields we must never echo
 * (`clone_path`, `system_prompt`, provider settings) are dropped at parse time.
 */

export const SeveritySchema = z.enum(['CRITICAL', 'WARNING', 'SUGGESTION']);
export type Severity = z.infer<typeof SeveritySchema>;

export const VerdictSchema = z.enum(['request_changes', 'approve', 'comment']);
export type Verdict = z.infer<typeof VerdictSchema>;

/** GET /agents item (subset of `Agent`; no system_prompt). */
export const AgentSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullish(),
  provider: z.string(),
  model: z.string(),
  enabled: z.boolean(),
});
export type Agent = z.infer<typeof AgentSchema>;

/** GET /repos item (subset of `Repo`; no clone_path). */
export const RepoSchema = z.object({
  id: z.string(),
  full_name: z.string(),
});
export type Repo = z.infer<typeof RepoSchema>;

/** GET /repos/:id/pulls/:number and GET /repos/:id/pulls items (subset of `PrMeta`). */
export const PrRefSchema = z.object({
  id: z.string().nullish(),
  number: z.number().int(),
});
export type PrRef = z.infer<typeof PrRefSchema>;

/** GET /pulls/:id/runs/active item. */
export const ActiveRunSchema = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  ran_at: z.string().nullish(),
});
export type ActiveRun = z.infer<typeof ActiveRunSchema>;

/** GET /pulls/:id/runs item (subset of `RunSummary`). */
export const RunSummarySchema = z.object({
  run_id: z.string(),
  agent_id: z.string().nullable(),
  agent_name: z.string().nullable(),
  status: z.string().nullable(), // running | done | failed | cancelled
  error: z.string().nullish(),
  duration_ms: z.number().nullish(),
  cost_usd: z.number().nullish(),
  ran_at: z.string().nullish(),
  score: z.number().nullish(),
});
export type RunSummary = z.infer<typeof RunSummarySchema>;

/** A persisted finding (subset of `FindingRecord`). */
export const FindingSchema = z.object({
  id: z.string(),
  severity: SeveritySchema,
  category: z.string(),
  title: z.string(),
  file: z.string(),
  start_line: z.number().int(),
  end_line: z.number().int().nullish(),
  rationale: z.string(),
  suggestion: z.string().nullish(),
  confidence: z.number(),
  dismissed_at: z.string().nullish(),
});
export type Finding = z.infer<typeof FindingSchema>;

/** A persisted review (subset of `ReviewRecord`). */
export const ReviewSchema = z.object({
  id: z.string(),
  run_id: z.string().nullish(),
  agent_name: z.string().nullish(),
  verdict: VerdictSchema.nullable(),
  score: z.number().nullable(),
  findings: z.array(FindingSchema),
});
export type Review = z.infer<typeof ReviewSchema>;

/** GET /runs/:id — `RunDetail = RunSummary & { pr_id, review }`. */
export const RunDetailSchema = RunSummarySchema.extend({
  pr_id: z.string().nullable(),
  review: ReviewSchema.nullable(),
});
export type RunDetail = z.infer<typeof RunDetailSchema>;

/** POST /pulls/:id/review response (subset of `ReviewRunResponse`). */
export const StartReviewResultSchema = z.object({
  pr_id: z.string(),
  runs: z.array(
    z.object({
      run_id: z.string(),
      agent_id: z.string(),
      agent_name: z.string(),
    }),
  ),
});
export type StartReviewResult = z.infer<typeof StartReviewResultSchema>;

/** GET /repos/:id/conventions item (subset of `ConventionCandidate`). */
export const ConventionSchema = z.object({
  id: z.string(),
  rule: z.string(),
  evidence_path: z.string(),
  evidence_snippet: z.string(),
  confidence: z.number(),
  status: z.string(), // pending | accepted | rejected
});
export type Convention = z.infer<typeof ConventionSchema>;

export interface DevDigestApi {
  /** GET /agents */
  listAgents(): Promise<Agent[]>;
  /** GET /repos */
  listRepos(): Promise<Repo[]>;
  /** GET /repos/:id/pulls/:number — refreshes the PR row from GitHub if a token exists. */
  getPullByNumber(repoId: string, prNumber: number): Promise<PrRef>;
  /** GET /repos/:id/pulls — syncs the PR list from GitHub (used once, on a 404). */
  syncPulls(repoId: string): Promise<void>;
  /** GET /pulls/:id/runs/active */
  activeRuns(prId: string): Promise<ActiveRun[]>;
  /** POST /pulls/:id/review body `{agentId}` — creates ONE paid run (never `all`). */
  startReview(prId: string, agentId: string): Promise<StartReviewResult>;
  /** GET /pulls/:id/runs — newest first. */
  listRuns(prId: string): Promise<RunSummary[]>;
  /** GET /runs/:id */
  getRun(runId: string): Promise<RunDetail>;
  /** GET /repos/:id/conventions — all statuses; callers filter. */
  listConventions(repoId: string): Promise<Convention[]>;
}

export type ApiErrorKind = 'unreachable' | 'not_found' | 'rate_limited' | 'validation' | 'server';

/** Typed failure of a DevDigest API call; `message` is ready to show the model. */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly kind: ApiErrorKind,
    message: string,
    readonly details: { status?: number; code?: string; retryAfterSec?: number } = {},
  ) {
    super(message);
  }

  get retryAfterSec(): number | undefined {
    return this.details.retryAfterSec;
  }
}
