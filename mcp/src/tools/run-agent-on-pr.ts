import { z } from 'zod';
import { ToolError, formatRun, runningResult } from '../format.js';
import { resolveAgent, resolvePull, resolveRepo } from '../resolve.js';
import { waitForRun } from '../wait.js';
import { defineTool, guard, limitField, prField, repoField, responseFormatField, type ToolExtra } from './tool.js';

const MAX_WAIT_SECONDS = 300;

function startedAt(ranAt: string | null | undefined): string {
  if (!ranAt) return '';
  const date = new Date(ranAt);
  return Number.isNaN(date.getTime()) ? '' : ` (started ${date.toTimeString().slice(0, 8)})`;
}

/** Sends MCP progress notifications while waiting, if the client asked for them. */
function progressReporter(extra: ToolExtra, totalMs: number) {
  const token = extra._meta?.progressToken;
  if (token === undefined) return undefined;
  return async (elapsedMs: number) => {
    const seconds = Math.round(elapsedMs / 1000);
    try {
      await extra.sendNotification({
        method: 'notifications/progress',
        params: {
          progressToken: token,
          progress: seconds,
          total: Math.round(totalMs / 1000),
          message: `running… ${seconds}s`,
        },
      });
    } catch {
      // Progress is best-effort; never fail the wait because a notification failed.
    }
  };
}

export const runAgentOnPrTool = defineTool({
  name: 'run_agent_on_pr',
  description:
    'Review a GitHub pull request with one DevDigest reviewer agent and wait for the result. Use when asked to review or check a PR. Returns the verdict and top findings (severity, file, line). Spends LLM credits. If still running when the wait ends, returns status=running and a run_id for get_findings.',
  inputSchema: {
    repo: repoField('Repository as owner/name, e.g. acme/payments-api.'),
    pr: prField('Pull request number.'),
    agent: z.string().min(1).describe('Agent id or exact name from list_agents.'),
    wait_seconds: z
      .number()
      .int()
      .min(1)
      .max(MAX_WAIT_SECONDS)
      .optional()
      .describe('Max seconds to wait. Default 300.'),
    limit: limitField('Max findings returned.'),
    response_format: responseFormatField(),
  },
  annotations: {
    title: 'Run DevDigest review on a PR',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  },
  handler: (deps) => async (args, extra) =>
    guard(deps, async () => {
      const repo = await resolveRepo(deps.api, args.repo);
      const pull = await resolvePull(deps.api, repo, args.pr);
      const agent = await resolveAgent(deps.api, args.agent);

      // Attach instead of starting a second paid run of the same agent on this PR.
      const active = (await deps.api.activeRuns(pull.id)).find((r) => r.agent_id === agent.id);
      let runId: string;
      const notes: string[] = [];
      if (active) {
        runId = active.run_id;
        notes.push(`attached to the run already in progress${startedAt(active.ran_at)}`);
      } else {
        const started = await deps.api.startReview(pull.id, agent.id);
        const first = started.runs[0];
        if (!first) {
          throw new ToolError(
            `DevDigest did not start a run for agent '${agent.name}' — call list_agents and check the agent, then retry.`,
          );
        }
        runId = first.run_id;
      }

      const timeoutMs = Math.min(deps.config.waitTimeoutMs, (args.wait_seconds ?? MAX_WAIT_SECONDS) * 1000);
      const onProgress = progressReporter(extra, timeoutMs);
      const result = await waitForRun(deps.api, runId, {
        timeoutMs,
        pollMs: deps.config.pollMs,
        signal: extra.signal,
        ...(deps.sleep ? { sleep: deps.sleep } : {}),
        ...(deps.now ? { now: deps.now } : {}),
        ...(onProgress ? { onProgress } : {}),
      });
      if (result.timedOut) return runningResult(runId);

      return formatRun(result.run, {
        limit: args.limit,
        format: args.response_format,
        prLabel: pull.label,
        agentLabel: agent.name,
        notes,
      });
    }),
});
