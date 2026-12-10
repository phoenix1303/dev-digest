import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api/types.js';
import { ToolError } from '../src/format.js';
import { parseRepoArg, pickAgent, resolvePull, resolveRepo } from '../src/resolve.js';
import { AGENTS, FakeDevDigestApi, REPO } from './fake-api.js';

async function toolError(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof ToolError) return err.message;
    throw err;
  }
  throw new Error('expected a ToolError');
}

describe('parseRepoArg', () => {
  it('accepts owner/name and rejects anything else with the lead-forward message', () => {
    expect(parseRepoArg('acme/payments-api')).toMatchObject({ owner: 'acme', name: 'payments-api' });
    for (const bad of ['acme', 'acme/x/y', 'https://github.com/acme/x', '']) {
      expect(() => parseRepoArg(bad)).toThrow("repo must be 'owner/name', e.g. acme/payments-api.");
    }
  });
});

describe('resolveRepo', () => {
  it('matches full_name case-insensitively', async () => {
    const api = new FakeDevDigestApi();
    expect(await resolveRepo(api, 'ACME/Payments-API')).toEqual(REPO);
  });

  it('not imported → lists up to 10 imported repos and points at the studio', async () => {
    const api = new FakeDevDigestApi();
    api.repos = Array.from({ length: 12 }, (_, i) => ({ id: `r${i}`, full_name: `org/repo${i}` }));
    const message = await toolError(resolveRepo(api, 'foo/bar'));
    expect(message).toMatch(/^Repo 'foo\/bar' is not imported in DevDigest\. Imported: org\/repo0, /);
    expect(message).toContain('org/repo9, … (+2)');
    expect(message).not.toContain('org/repo10');
    expect(message.endsWith('Add it in the studio (http://localhost:3000).')).toBe(true);
  });
});

describe('resolvePull', () => {
  it('returns the PR id and label', async () => {
    const api = new FakeDevDigestApi();
    expect(await resolvePull(api, REPO, 482)).toEqual({ id: 'pr-482', number: 482, label: 'acme/payments-api#482' });
    expect(api.called('syncPulls')).toHaveLength(0);
  });

  it('on 404 syncs once and retries', async () => {
    const api = new FakeDevDigestApi();
    api.prsAfterSync.add(500);
    expect((await resolvePull(api, REPO, 500)).id).toBe('pr-500');
    expect(api.called('syncPulls')).toHaveLength(1);
    expect(api.called('getPullByNumber')).toHaveLength(2);
  });

  it('still 404 after the sync → lead-forward error', async () => {
    const api = new FakeDevDigestApi();
    expect(await toolError(resolvePull(api, REPO, 999))).toBe(
      'PR #999 not found in acme/payments-api. Check the number; new PRs need a GitHub token in Settings.',
    );
    expect(api.called('syncPulls')).toHaveLength(1);
  });

  it('propagates non-404 API errors', async () => {
    const api = new FakeDevDigestApi();
    api.failWith.getPullByNumber = new ApiError('unreachable', 'down');
    await expect(resolvePull(api, REPO, 482)).rejects.toBeInstanceOf(ApiError);
  });
});

describe('pickAgent', () => {
  it('by uuid/id or exact case-insensitive name', () => {
    expect(pickAgent(AGENTS, 'agent-sec').name).toBe('Security Reviewer');
    expect(pickAgent(AGENTS, '  security reviewer ').id).toBe('agent-sec');
  });

  it('no match → points to list_agents (no fuzzy/prefix match)', () => {
    expect(() => pickAgent(AGENTS, 'secu')).toThrow(
      "Agent 'secu' not found — call list_agents for a valid id or exact name.",
    );
  });

  it('ambiguous name → lists ids and asks for the id', () => {
    const agents = [...AGENTS, { ...AGENTS[1]!, id: 'agent-sec-2' }];
    expect(() => pickAgent(agents, 'Security Reviewer')).toThrow(
      "Agent name 'Security Reviewer' matches 2 agents (ids: agent-sec, agent-sec-2) — pass the id.",
    );
  });
});
