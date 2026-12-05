# M3 · Smart Diff (server)

Client side: `client/specs/M3-smart-diff.md`.

## Goal
A flat "Files changed" list makes the reviewer read lock files, migrations and
docs with the same attention as the real change. Smart Diff classifies every
changed file by its role so the UI can show the substance first and fold the
mechanical rest, and tells the UI which lines carry agent findings.

## User-visible behaviour
- `GET /pulls/:id/smart-diff` (workspace-scoped) returns a `SmartDiff`:
  - `groups` in the fixed order **core → tests → wiring → docs → boilerplate**;
    empty groups are omitted; inside a group files keep their stored order.
  - each file: `path`, `additions`, `deletions`, `finding_lines` — the sorted,
    unique `start_line`s of findings on that path from the PR's **latest
    review round** (newest `kind='review'` review per agent, the same rule as
    the PR-list findings column).
  - `split_suggestion`: stub `{ too_big: false, total_lines: Σ(additions + deletions), proposed_splits: [] }`.
- Classification is a pure path rule (`classifyFile`), first match wins:
  1. **boilerplate** — lock files (`package-lock.json`, `pnpm-lock.yaml`,
     `yarn.lock`, `go.sum`, `Cargo.lock`, `poetry.lock`, `*.lock`),
     `__snapshots__/` or `*.snap`, anything under `db/migrations/`,
     `*.generated.*` / `*.gen.*`, `*.min.js`, `dist/` or `vendor/` segments.
  2. **tests** — `*.test.*` / `*.spec.*`, or a `__tests__`, `test`, `tests`,
     `e2e`, `__mocks__`, `__fixtures__` segment.
  3. **docs** — `.md/.mdx/.rst/.txt`, a `docs` segment, `LICENSE*`, `CHANGELOG*`.
  4. **wiring** — `package.json`, `Dockerfile`, `server.ts`, `app.ts`,
     `main.ts`, `config.ts`, `routes.ts`, `tsconfig*.json`, `*.config.*`,
     `.env*`, `docker-compose*`, `.github/`, `.yml/.yaml/.toml/.ini`, barrels
     (`index.ts|tsx|js|mjs`), a `config` segment.
  5. **core** — everything else.
- Unknown / foreign PR → 404; a non-uuid id → 422 `validation_error`.

## Contract & data changes
- `SmartDiffRole` (both `vendor/shared` copies) gains `tests` and `docs`:
  `['core', 'tests', 'wiring', 'docs', 'boilerplate']`.
- New module `modules/smart-diff/` (constants, classify, types, helpers,
  repository, service, routes, index); registered in `modules/index.ts`.
- `modules/pulls/index.ts` — pure barrel exposing `latestRoundReviewIds`, applied in
  `SmartDiffService` (the reader only lists reviews and finding refs, workspace-scoped).
- No DB schema change, no migration, no LLM call.

## Out of scope
- `pseudocode_summary` (stays absent), real split suggestions.
- Persisting the classification.

## Acceptance
Full P1 list (server + client — client details in `client/specs/M3-smart-diff.md`).
- [ ] 1. Groups core → tests → wiring → docs → boilerplate, empty groups hidden → `test/smart-diff-service.test.ts`, client `DiffTab/helpers.test.ts`, `DiffTab.test.tsx` #1
- [ ] 2. Lock files / migrations / snapshots → boilerplate → `test/smart-diff-classify.test.ts`, `test/smart-diff.it.test.ts`
- [ ] 3. Group header shows label, hint, `● N` only when N > 0 (files with findings), `{count} files` → `DiffTab.test.tsx` #1
- [ ] 4. Docs & boilerplate collapsed by default, other groups expanded; FileCard auto-expand rule kept → `DiffTab.test.tsx` #1
- [ ] 5. Original order = flat GitHub order → `DiffTab.test.tsx` #1
- [ ] 6. Red dot only on files with findings, separate from the comment counter → `diff-viewer/FileCard/FileCard.test.tsx`, `DiffTab.test.tsx` #2
- [ ] 7. FindingCard (Accept / Dismiss) under the finding's line, colored left bar + `blocker` / `warning` / `suggestion` tag → `FileCard.test.tsx`, `DiffTab.test.tsx` #2, `diff-viewer/findings.test.ts`
- [ ] 8. Latest review round only (newest review per agent, own workspace only) → `test/smart-diff-service.test.ts`, `test/smart-diff.it.test.ts`, client `DiffTab/helpers.test.ts`
- [ ] 9. 404 outside the workspace, 422 `validation_error` for a bad id → `test/smart-diff-service.test.ts`, `test/smart-diff.it.test.ts`
- [ ] 10. Agent runs tab (FindingsPanel / FindingCard) unchanged → existing `FindingCard.test.tsx`, `FindingsPanel.test.tsx` stay green
- [ ] 11. Contract identical in both `vendor/shared` copies → `./scripts/check-shared-drift.sh`
