import { z } from 'zod';
import { ApiError, type RunSummary } from '../api/types.js';
import { ToolError, formatRun } from '../format.js';
import { pickAgent, resolvePull, resolveRepo } from '../resolve.js';
import { defineTool, guard, limitField, prField, repoField, responseFormatField } from './tool.js';

function byNewest(a: RunSummary, b: RunSummary): number {
  return (b.ran_at ?? '').localeCompare(a.ran_at ?? '');
}

export const getFindingsTool = defineTool({
  name: 'get_findings',
  description:
    'Get the verdict and top findings of a DevDigest review that already ran. Use to re-read results or to check a run that returned status=running. Pass run_id, or repo + pr (optionally agent) for the latest finished run. Never starts a new review.',
  inputSchema: {
    run_id: z.string().uuid().optional().describe('Run id from run_agent_on_pr.'),
    repo: repoField('owner/name; use with pr instead of run_id.').optional(),
    pr: prField('Pull request number; use with repo.').optional(),
    agent: z.string().min(1).optional().describe('Optional agent id or name to filter runs.'),
    limit: limitField(),
    response_format: responseFormatField(),
  },
  annotations: {
    title: 'Get DevDigest review findings',
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (deps) => async (args) =>
    guard(deps, async () => {
      const view = { limit: args.limit, format: args.response_format };

      if (args.run_id) {
        const runId = args.run_id;
        const run = await deps.api.getRun(runId).catch((err: unknown) => {
          if (err instanceof ApiError && err.kind === 'not_found') {
            throw new ToolError(`Run '${runId}' not found — call get_findings(repo, pr) to see the latest run.`);
          }
          throw err;
        });
        return formatRun(run, view);
      }

      if (!args.repo || args.pr === undefined) throw new ToolError('Pass run_id, or repo and pr.');

      const repo = await resolveRepo(deps.api, args.repo);
      const pull = await resolvePull(deps.api, repo, args.pr);
      let runs = [...(await deps.api.listRuns(pull.id))].sort(byNewest);
      if (args.agent) {
        const agent = pickAgent(await deps.api.listAgents(), args.agent);
        runs = runs.filter((r) => r.agent_id === agent.id);
      }
      const newest = runs[0];
      if (!newest) throw new ToolError(`No review runs for ${pull.label} yet — call run_agent_on_pr.`);

      const latestDone = runs.find((r) => r.status === 'done');
      if (!latestDone) {
        return formatRun(await deps.api.getRun(newest.run_id), { ...view, prLabel: pull.label });
      }

      const notes: string[] = [];
      if (newest !== latestDone && (newest.status === 'running' || newest.status === 'failed')) {
        const who = newest.agent_name ?? 'unknown agent';
        notes.push(
          newest.status === 'running'
            ? `a newer run (${who}) is still running: run_id ${newest.run_id}`
            : `a newer run (${who}) failed: run_id ${newest.run_id}`,
        );
      }
      return formatRun(await deps.api.getRun(latestDone.run_id), { ...view, prLabel: pull.label, notes });
    }),
});
