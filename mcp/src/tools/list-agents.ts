import { z } from 'zod';
import { formatAgentDescription, jsonResult } from '../format.js';
import { defineTool, guard } from './tool.js';

export const listAgentsTool = defineTool({
  name: 'list_agents',
  description:
    'List the reviewer agents configured in DevDigest (AI code-review bots for pull requests). Returns id, name, model and enabled flag for each. Call this first to get a valid agent for run_agent_on_pr.',
  inputSchema: {
    include_disabled: z.boolean().default(true).describe('Also list disabled agents.'),
  },
  annotations: {
    title: 'List DevDigest reviewer agents',
    readOnlyHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: (deps) => async (args) =>
    guard(deps, async () => {
      const agents = (await deps.api.listAgents()).filter((a) => args.include_disabled || a.enabled);
      if (agents.length === 0) {
        return jsonResult({
          agents: [],
          hint: 'No agents configured. Create one in the DevDigest studio → Agents.',
        });
      }
      return jsonResult({
        // Explicit field list: never system_prompt or provider settings.
        agents: agents.map((a) => ({
          id: a.id,
          name: a.name,
          description: formatAgentDescription(a.description),
          provider: a.provider,
          model: a.model,
          enabled: a.enabled,
        })),
        next: 'run_agent_on_pr(repo, pr, agent=<id or name>)',
      });
    }),
});
