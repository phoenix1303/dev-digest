# mcp — devdigest-mcp

Local stdio MCP server, a thin client of the running DevDigest API. TypeScript 5 · Zod 3 ·
`@modelcontextprotocol/sdk` v1 · vitest 2. Package manager: npm.

## Where things are
- `src/index.ts` — composition root + stdio entrypoint (logs → stderr, SIGINT/SIGTERM)
- `src/server.ts` — `createServer(deps)`: `McpServer`, `INSTRUCTIONS`, registers the 5 tools
- `src/tools/*.ts` — one tool per file (`defineTool` in `tools/tool.ts`)
- `src/api/types.ts` — PORT `DevDigestApi` (the 9-call allowlist) + minimal zod response schemas + `ApiError`
- `src/api/http-client.ts` — ADAPTER (`fetch` + timeout, parses every response)
- `src/resolve.ts` · `src/wait.ts` · `src/format.ts` · `src/untrusted.ts` · `src/config.ts`
- Contract: `specs/M4-devdigest-mcp.md` (tool names, descriptions, schemas, annotations, errors)

## Commands
`npm run typecheck` · `npm test` · `npm run build` (emits `dist/`) · `npm run smoke` (API running) · `npm run inspect`

## Hard rules
- **stdout is the MCP protocol.** Log only via `console.error`; `console.log` is banned in `src/` (a test enforces it). Launch with `node dist/index.js`, never `npm run`/`npx`.
- `process.env` is read only in `src/config.ts`.
- No imports from `server/`, `reviewer-core/` or `@devdigest/shared`; keep own minimal zod schemas, parsed at the HTTP boundary.
- The `DevDigestApi` port is the real permission boundary: exactly the 9 calls of the allowlist; no generic `request()`, no PUT/PATCH/DELETE, never `/settings` or `/providers`. Adding a call = spec change + allowlist test change.
- Author-controlled text (findings, conventions, run errors) goes only into an `<untrusted>` block (`content[1]` or inside an isError text) — never into the JSON summary.
- Tool names/descriptions/schemas/annotations change only together with `test/tool-list.contract.test.ts` and the spec; the budget test (≤ 6000 chars) must stay green.
- Never cancel a run from MCP; waiting ends, the run keeps going.

## Gotchas
- `dist/` is not rebuilt automatically — run `npm run build` after editing `src/`, or Claude Code keeps the old server.
- Tools are registered one by one in `server.ts` (not in a loop) so each handler keeps its concrete zod argument type.
- `scripts/smoke.ts` runs under Node's built-in type stripping (Node ≥ 22.18): keep it erasable syntax only.

## Read when relevant
- `README.md` — setup, env vars, tool table, error catalogue
- `specs/M4-devdigest-mcp.md` — the tool contract and acceptance list
- `../server/specs/M4-mcp-run-lookup.md` — the `GET /runs/:id` route this package depends on
- `INSIGHTS.md` — before non-trivial changes (SDK choice is recorded there)
