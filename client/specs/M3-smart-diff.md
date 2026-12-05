# M3 · Smart Diff (client)

Server side: `server/specs/M3-smart-diff.md`.

## Goal
Make the PR "Files changed" tab review-friendly: files grouped by role
(substance first, mechanical files folded) and agent findings shown right
under the code line they are about.

## User-visible behaviour
PR page → Files changed tab:

```
┌ </> Files changed · 7 files  +120 −14   [Show comments (2)] [Smart order|Original order] ┐
│ ▾ ■ Core   The substance of the change — review closely        ● 2  3 files │
│   ▸ ● src/rate-limit.ts                                  +84 −0             │
│     27 │ + const limit = …                                                  │
│     28 │ + redis.incr(key)                                     blocker ┃    │
│          ┌ CRITICAL  Missing TTL on the counter …  [Accept] [Dismiss] ┐     │
│ ▾ ■ Tests  Verifies the change                                    1 files   │
│ ▾ ■ Wiring Hooks the core into the app                            2 files   │
│ ▸ ■ Docs   Explains the change — skim                             1 files   │
│ ▸ ■ Boilerplate  Generated / mechanical — skim                    1 files   │
└─────────────────────────────────────────────────────────────────────────────┘
```

- Groups in fixed order core → tests → wiring → docs → boilerplate; empty
  groups hidden. Header: colored square, label, hint, `● N` (only when N > 0 —
  files with findings), `{count} files`.
- Docs and boilerplate start collapsed; the others expanded. Inside a group a
  file card keeps the existing auto-expand rule (≤ 200 changed lines).
- **Smart order / Original order** toggle: original = flat GitHub order.
- After a review run: a red dot on file cards with findings; each finding of
  the latest round renders as a FindingCard (Accept / Dismiss) under its line,
  the line gets a colored left bar and a `blocker` / `warning` / `suggestion`
  tag. Findings whose line is not in the shown patch are listed under
  "N findings outside the shown diff" at the top of the file.

## Contract & data changes
- Both `vendor/shared` copies: `SmartDiffRole` adds `tests`, `docs`.
- `lib/hooks/keys.ts` → `smartDiff` (under the `reviews` prefix so review /
  accept / dismiss invalidations refresh it); `lib/hooks/smart-diff.ts` →
  `useSmartDiff`, `useInvalidateSmartDiff`.
- `components/diff-viewer`: `findings.ts` (`DiffFindingsApi`, pure helpers),
  `UnanchoredFindings/`, `FileCard` / `CodeLine` / `DiffViewer` take an
  optional `findings` prop. The FindingCard is injected via `renderFinding`
  (the shared component never imports from `@/app`).
- `DiffTab`: `OrderToggle`, `RoleGroup`, `SmartDiffGroups`; `helpers.ts`
  (`latestRoundFindings`, `groupFindingsByPath`, `groupFilesByRole`).
- i18n: `messages/en/prReview.json` → `smartDiff.*`; `messages/en/shell.json`
  → `diffViewer.hasFindings`, `unanchoredFindingsTitle`, `severityTag.*`.

## Out of scope
- Agent runs tab / FindingsPanel behaviour, pseudocode summaries, split suggestions.

## Acceptance
- [ ] Group order, collapsed defaults, `● N`, original order → `DiffTab.test.tsx`, `DiffTab/helpers.test.ts`
- [ ] Dot, inline FindingCard, severity tag, outside-the-diff block → `diff-viewer/FileCard/FileCard.test.tsx`, `diff-viewer/findings.test.ts`
- [ ] Accept from the inline card calls the finding action → `DiffTab.test.tsx`
