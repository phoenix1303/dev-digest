# M4 · Run lookup for the MCP server (server)

MCP side: `mcp/specs/M4-devdigest-mcp.md` (the `devdigest-mcp` stdio server that calls this route).

## Goal
Run status was only available per PR (`GET /pulls/:id/runs`). The `devdigest-mcp`
server needs to look up ONE run by id — to wait for a review it started
(`run_agent_on_pr` polls it) and to re-read a finished run (`get_findings(run_id)`).

## User-visible behaviour
- `GET /runs/:id` (workspace-scoped) returns a `RunDetail`:
  - every `RunSummary` field (`run_id`, `agent_id`, `agent_name`, `provider`, `model`,
    `status` running|done|failed|cancelled, `error`, `duration_ms`, tokens, `cost_usd`,
    `findings_count`, `grounding`, `ran_at`, `score`, `blockers`);
  - `pr_id` — the PR the run reviewed (nullable column);
  - `review` — the `ReviewRecord` (verdict, summary, score, findings) the run produced,
    or `null` while the run is running / when it failed or was cancelled before persisting one.
    `status = done` implies `review` is present: the executor saves the review and trace
    before marking the run done.
- Errors: non-uuid id → 422 `validation_error`; unknown id or a run in another
  workspace → 404 `not_found` (same envelope `{error:{code,message}}`).
- No UI change. Polled by MCP every ~3 s (global rate limit 120/min applies).

## Contract & data changes
- `@devdigest/shared` `contracts/review-api.ts` (both copies):
  `RunDetail = RunSummary.extend({ pr_id: string | null, review: ReviewRecord | null })`. Additive.
- Route: `reviews/routes.ts` `GET /runs/:id` (`IdParams`, `getContext`) → `ReviewService.getRun`.
- Repository (ring 4, rows mapped to contracts inside): `run.repo.ts getRunForWorkspace`
  (shares the `toRunSummary` mapper with `listRunsForPull`), `review.repo.ts reviewForRun`
  (newest review with `reviews.run_id = :id`, mapped via `reviewToDto`).
- DB: none (no schema change, no migration). `reviews.run_id` has no index — fine locally.

## Out of scope
- Duplicate-run guard in `ReviewService.runReview` (lives in MCP for now; follow-up).
- Port-migration of the legacy `reviews` module (service still takes `Container`).
- Any change to the existing run routes (`/runs/:id/events|trace|cancel`, `DELETE /runs/:id`).

## Acceptance
- [x] `GET /runs/:id` returns `running|done` right after `POST /pulls/:id/review`, then `done`
      with `pr_id`, `review.verdict` and grounded findings — `test/reviews.it.test.ts` (M4: GET /runs/:id …).
- [x] Unknown run → 404; run from another workspace → 404 — `test/reviews.it.test.ts` (M4: … 404 …).
- [x] Non-uuid id → 422 — `test/routes-smoke.test.ts`.
- [x] `RunDetail` identical in both shared copies — `./scripts/check-shared-drift.sh`.
- [x] `ReviewService.getRun` uses no row types and no new container access.
