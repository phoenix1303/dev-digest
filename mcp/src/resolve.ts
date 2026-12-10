import { ApiError, type Agent, type DevDigestApi, type Repo } from './api/types.js';
import { ToolError } from './format.js';

/**
 * Names → ids. The model passes flat, human values (`repo:"owner/name"`,
 * `pr:<number>`, `agent:<id or exact name>`); these helpers turn them into the
 * DevDigest ids the API needs, or throw a `ToolError` that names the next step.
 */

export const REPO_PATTERN = /^[\w.-]+\/[\w.-]+$/;
export const BAD_REPO_MESSAGE = "repo must be 'owner/name', e.g. acme/payments-api.";
const MAX_LISTED_REPOS = 10;
const MAX_ECHO = 80;

function echo(value: string): string {
  return value.length <= MAX_ECHO ? value : `${value.slice(0, MAX_ECHO - 1)}…`;
}

export function parseRepoArg(repo: string): { owner: string; name: string; fullName: string } {
  const value = repo.trim();
  if (!REPO_PATTERN.test(value)) throw new ToolError(BAD_REPO_MESSAGE);
  const [owner = '', name = ''] = value.split('/');
  return { owner, name, fullName: value };
}

export async function resolveRepo(api: DevDigestApi, repo: string): Promise<Repo> {
  const { fullName } = parseRepoArg(repo);
  const repos = await api.listRepos();
  const wanted = fullName.toLowerCase();
  const match = repos.find((r) => r.full_name.toLowerCase() === wanted);
  if (match) return match;
  const imported = repos.slice(0, MAX_LISTED_REPOS).map((r) => r.full_name);
  const more = repos.length > MAX_LISTED_REPOS ? `, … (+${repos.length - MAX_LISTED_REPOS})` : '';
  throw new ToolError(
    `Repo '${fullName}' is not imported in DevDigest. Imported: ${imported.length > 0 ? imported.join(', ') + more : 'none'}. ` +
      'Add it in the studio (http://localhost:3000).',
  );
}

export interface ResolvedPull {
  id: string;
  number: number;
  /** "owner/name#n" */
  label: string;
}

/** PR by number; on a 404 sync the PR list from GitHub once and retry. */
export async function resolvePull(api: DevDigestApi, repo: Repo, prNumber: number): Promise<ResolvedPull> {
  const missing = new ToolError(
    `PR #${prNumber} not found in ${repo.full_name}. Check the number; new PRs need a GitHub token in Settings.`,
  );
  const lookup = async () => {
    const pr = await api.getPullByNumber(repo.id, prNumber);
    if (!pr.id) throw missing;
    return { id: pr.id, number: pr.number, label: `${repo.full_name}#${pr.number}` };
  };
  try {
    return await lookup();
  } catch (err) {
    if (!(err instanceof ApiError && err.kind === 'not_found')) throw err;
  }
  await api.syncPulls(repo.id);
  try {
    return await lookup();
  } catch (err) {
    if (err instanceof ApiError && err.kind === 'not_found') throw missing;
    throw err;
  }
}

/** Agent by exact id, else by exact (case-insensitive) name; 0 or >1 matches → ToolError. */
export function pickAgent(agents: Agent[], agent: string): Agent {
  const wanted = agent.trim();
  const byId = agents.find((a) => a.id === wanted);
  if (byId) return byId;
  const lower = wanted.toLowerCase();
  const byName = agents.filter((a) => a.name.trim().toLowerCase() === lower);
  if (byName.length === 1 && byName[0]) return byName[0];
  if (byName.length > 1) {
    throw new ToolError(
      `Agent name '${echo(wanted)}' matches ${byName.length} agents (ids: ${byName.map((a) => a.id).join(', ')}) — pass the id.`,
    );
  }
  throw new ToolError(`Agent '${echo(wanted)}' not found — call list_agents for a valid id or exact name.`);
}

export async function resolveAgent(api: DevDigestApi, agent: string): Promise<Agent> {
  return pickAgent(await api.listAgents(), agent);
}
