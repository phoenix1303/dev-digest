# INSIGHTS — mcp

Non-obvious learnings for this module, maintained by the `engineering-insights` skill.
Read before non-trivial changes. **Append-only**: correct an entry with a dated
`CORRECTION:` bullet below it; don't edit or delete. Promote an entry to `AGENTS.md`
only if an agent is likely to hit it on most tasks. Prune in a periodic human review
when the file passes ~200 entries.

<!-- Entry: - YYYY-MM-DD · <ALWAYS/NEVER/do X> because <why> — evidence: path/to/file.ts (symbol) -->

## What Works

## What Doesn't Work

## Codebase Patterns

## Tool & Library Notes
- 2026-12-05 · SDK decision (S3.1): use `@modelcontextprotocol/sdk` **v1, pinned 1.32.2** (latest dist-tag, peer `zod ^3.25 || ^4.0`) with `zod` pinned 3.25.76, NOT v2 `@modelcontextprotocol/server` — v2 latest (2.4.0) is stable but depends on `zod ^4.2.0`, which breaks the plan's Zod 3 API requirement (same zod major as server/reviewer-core). Inspector pinned `@modelcontextprotocol/inspector@2.18.0` (dev-time `npx` only) — evidence: mcp/package.json (dependencies, scripts.inspect)
- 2026-12-05 · SDK v1 emits `pattern` with an escaped slash (`^[\w.-]+\/[\w.-]+$`) and adds `$schema` + `execution.taskSupport` to every tool in `tools/list`; compare patterns semantically (RegExp test), not as strings, and count these keys in the startup budget — evidence: mcp/test/tool-list.contract.test.ts ('repo pattern accepts owner/name only')

## Recurring Errors & Fixes

## Session Notes

## Open Questions
- 2026-12-05 · `npm audit --omit=dev` flags `zod <4.6.6` (GHSA-mrhx-c7xc-m3w5, memory exhaustion on oversized constrained collections); kept on Zod 3 to match the plan and the other packages — revisit when the repo moves to Zod 4 (then v2 SDK becomes an option too).
