import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { Convention, Finding, RunDetail, Severity, Verdict } from './api/types.js';
import { wrapUntrusted } from './untrusted.js';

/**
 * Presentation only: sort, limit, truncate, wrap untrusted text.
 *
 * Response layout (plan Appendix A §A.0):
 *  - content[0] — compact JSON summary built from our own/trusted values (always JSON.parse-able);
 *  - content[1] — only when author-controlled text is returned:
 *                 `<untrusted source="devdigest:…">[…JSON…]</untrusted>`;
 *  - errors     — `isError: true`, one text block naming the next step.
 * `<untrusted>` is never embedded inside a JSON string field.
 */

export type ResponseFormat = 'concise' | 'detailed';
export type RunStatus = 'running' | 'done' | 'failed' | 'cancelled';

export interface FindingConcise {
  severity: Severity;
  file: string;
  line: number;
  title: string;
  message: string;
}

export interface FindingDetailed extends FindingConcise {
  id: string;
  end_line: number | null;
  category: string;
  confidence: number;
  rationale: string;
  suggestion: string | null;
}

export interface DoneSummary {
  status: 'done';
  run_id: string;
  /** "owner/name#n" — omitted when only a run_id is known. */
  pr?: string;
  agent: string;
  verdict: Verdict | null;
  score: number | null;
  counts: Record<Severity, number>;
  note: string;
}

export interface PendingSummary {
  status: 'running' | 'cancelled';
  run_id: string;
  hint: string;
}

/** Message shown to the model; tool handlers turn it into an isError result. */
export class ToolError extends Error {
  override readonly name = 'ToolError';
}

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;
const MESSAGE_MAX = 160;
const RATIONALE_MAX = 2000;
const SUGGESTION_MAX = 1000;
const SNIPPET_MAX = 300;
const AGENT_DESCRIPTION_MAX = 120;

const SEVERITY_ORDER: Record<Severity, number> = { CRITICAL: 0, WARNING: 1, SUGGESTION: 2 };

export function truncate(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

export function jsonResult(summary: unknown, untrusted?: { source: string; items: unknown[] }): CallToolResult {
  const content: CallToolResult['content'] = [{ type: 'text', text: JSON.stringify(summary) }];
  if (untrusted && untrusted.items.length > 0) {
    content.push({ type: 'text', text: wrapUntrusted(untrusted.source, JSON.stringify(untrusted.items)) });
  }
  return { content };
}

export function toolError(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

// ---- Agents -------------------------------------------------------------

export function formatAgentDescription(description: string | null | undefined): string {
  return truncate((description ?? '').trim(), AGENT_DESCRIPTION_MAX);
}

// ---- Runs / findings ----------------------------------------------------

export interface FormatRunOptions {
  limit?: number;
  format?: ResponseFormat;
  /** "owner/name#n" when known. */
  prLabel?: string;
  /** Agent display name when known (falls back to the run's agent_name). */
  agentLabel?: string;
  /** Extra notes appended to `note` (e.g. "attached to the run already in progress"). */
  notes?: string[];
}

function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
      a.file.localeCompare(b.file) ||
      a.start_line - b.start_line,
  );
}

function toConcise(f: Finding): FindingConcise {
  return {
    severity: f.severity,
    file: f.file,
    line: f.start_line,
    title: f.title,
    message: truncate(f.rationale.replace(/\s+/g, ' ').trim(), MESSAGE_MAX),
  };
}

function toDetailed(f: Finding): FindingDetailed {
  return {
    ...toConcise(f),
    id: f.id,
    end_line: f.end_line ?? null,
    category: f.category,
    confidence: f.confidence,
    rationale: truncate(f.rationale, RATIONALE_MAX),
    suggestion: f.suggestion == null ? null : truncate(f.suggestion, SUGGESTION_MAX),
  };
}

function formatCost(costUsd: number | null | undefined): string | null {
  if (costUsd == null) return null;
  return `cost $${costUsd < 0.01 && costUsd > 0 ? costUsd.toFixed(4) : costUsd.toFixed(2)}`;
}

function formatDuration(ms: number | null | undefined): string | null {
  if (ms == null) return null;
  return `${Math.round(ms / 1000)}s`;
}

/** A finished (`done`) run → summary + untrusted findings block. */
export function formatReview(run: RunDetail, opts: FormatRunOptions = {}): CallToolResult {
  const limit = clampLimit(opts.limit);
  const all = run.review?.findings ?? [];
  const visible = all.filter((f) => !f.dismissed_at);
  const dismissed = all.length - visible.length;

  const counts: Record<Severity, number> = { CRITICAL: 0, WARNING: 0, SUGGESTION: 0 };
  for (const f of visible) counts[f.severity] += 1;

  const shown = sortFindings(visible).slice(0, limit);
  const items = opts.format === 'detailed' ? shown.map(toDetailed) : shown.map(toConcise);

  const noteParts = [
    `showing ${shown.length} of ${visible.length}` +
      (shown.length < visible.length ? ` (raise limit, max ${MAX_LIMIT})` : ''),
    dismissed > 0 ? `${dismissed} dismissed hidden` : null,
    formatCost(run.cost_usd),
    formatDuration(run.duration_ms),
    ...(opts.notes ?? []),
  ].filter((p): p is string => p !== null && p !== '');

  const summary: DoneSummary = {
    status: 'done',
    run_id: run.run_id,
    ...(opts.prLabel ? { pr: opts.prLabel } : {}),
    agent: opts.agentLabel ?? run.agent_name ?? run.review?.agent_name ?? run.agent_id ?? 'unknown',
    verdict: run.review?.verdict ?? null,
    score: run.review?.score ?? run.score ?? null,
    counts,
    note: noteParts.join(' · '),
  };
  return jsonResult(summary, { source: 'devdigest:findings', items });
}

export function runningHint(runId: string): string {
  return `Review still running (not cancelled). Call get_findings(run_id="${runId}") later.`;
}

export function runningResult(runId: string): CallToolResult {
  const summary: PendingSummary = { status: 'running', run_id: runId, hint: runningHint(runId) };
  return jsonResult(summary);
}

export function failedRunError(error: string | null | undefined): CallToolResult {
  return toolError(
    `Review failed: ${wrapUntrusted('devdigest:run-error', error?.trim() || 'unknown error')} ` +
      'Add the provider key in DevDigest → Settings, then call run_agent_on_pr again.',
  );
}

/** Any run state → the matching tool result (done / running / cancelled / failed). */
export function formatRun(run: RunDetail, opts: FormatRunOptions = {}): CallToolResult {
  switch (run.status) {
    case 'done':
      return formatReview(run, opts);
    case 'failed':
      return failedRunError(run.error);
    case 'cancelled': {
      const summary: PendingSummary = {
        status: 'cancelled',
        run_id: run.run_id,
        hint: 'Run was cancelled in the studio. Call run_agent_on_pr again to start a new review.',
      };
      return jsonResult(summary);
    }
    default:
      return runningResult(run.run_id);
  }
}

export function isTerminal(status: string | null | undefined): boolean {
  return status === 'done' || status === 'failed' || status === 'cancelled';
}

// ---- Conventions --------------------------------------------------------

export type ConventionStatusFilter = 'accepted' | 'pending' | 'all';

export interface FormatConventionsOptions {
  repo: string;
  status: ConventionStatusFilter;
  limit?: number;
  format?: ResponseFormat;
}

export function formatConventions(conventions: Convention[], opts: FormatConventionsOptions): CallToolResult {
  const limit = clampLimit(opts.limit);
  const matching = conventions
    .filter((c) => opts.status === 'all' || c.status === opts.status)
    .sort((a, b) => b.confidence - a.confidence);

  if (matching.length === 0) {
    const pending = conventions.filter((c) => c.status === 'pending').length;
    const hint =
      opts.status === 'accepted'
        ? 'No accepted conventions. Accept some in the studio (Repo → Conventions) or call get_conventions(repo, status="pending").'
        : 'No conventions extracted for this repo yet. Extract them in the studio (Repo → Conventions).';
    return jsonResult({ repo: opts.repo, status: opts.status, total: 0, pending, hint });
  }

  const shown = matching.slice(0, limit);
  const items = shown.map((c) =>
    opts.format === 'detailed'
      ? {
          rule: c.rule,
          evidence: c.evidence_path,
          confidence: c.confidence,
          id: c.id,
          status: c.status,
          snippet: truncate(c.evidence_snippet, SNIPPET_MAX),
        }
      : { rule: c.rule, evidence: c.evidence_path, confidence: c.confidence },
  );
  const summary = {
    repo: opts.repo,
    status: opts.status,
    total: matching.length,
    shown: shown.length,
    ...(shown.length < matching.length
      ? { note: `showing ${shown.length} of ${matching.length} — raise limit (max ${MAX_LIMIT}) for more` }
      : {}),
  };
  return jsonResult(summary, { source: 'devdigest:conventions', items });
}
