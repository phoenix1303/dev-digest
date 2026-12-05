import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { startPg, dockerAvailable, type PgFixture } from './helpers/pg.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/platform/config.js';
import { seed } from '../src/db/seed.js';
import * as t from '../src/db/schema.js';
import {
  MockEmbedder,
  MockGitClient,
  MockGitHubClient,
  MockLLMProvider,
  MockSecretsProvider,
} from '../src/adapters/mocks.js';

const hasDocker = await dockerAvailable();
const d = hasDocker ? describe : describe.skip;
const config = () => loadConfig({ ...process.env, NODE_ENV: 'test' } as NodeJS.ProcessEnv);

/**
 * M3 — Smart Diff HTTP surface over a real Postgres: role groups in fixed
 * order, finding lines from the latest review round only, tenancy + validation.
 */
d('M3 smart-diff (Testcontainers pg)', () => {
  let pg: PgFixture;
  let workspaceId: string;

  beforeAll(async () => {
    pg = await startPg();
    await seed(pg.handle.db);
    const [ws] = await pg.handle.db.select().from(t.workspaces);
    workspaceId = ws!.id;
  });
  afterAll(async () => {
    await pg?.stop();
  });

  function makeApp() {
    return buildApp({
      config: config(),
      db: pg.handle.db,
      overrides: {
        secrets: new MockSecretsProvider(),
        embedder: new MockEmbedder(),
        git: new MockGitClient(),
        github: new MockGitHubClient(),
        llm: { openrouter: new MockLLMProvider('openrouter') },
      },
    });
  }

  async function insertPr(wsId: string, name: string) {
    const [repo] = await pg.handle.db
      .insert(t.repos)
      .values({ workspaceId: wsId, owner: 'acme', name, fullName: `acme/${name}` })
      .returning();
    const [pr] = await pg.handle.db
      .insert(t.pullRequests)
      .values({
        workspaceId: wsId, repoId: repo!.id, number: 7, title: 'Rate limit', author: 'a', branch: 'feat/rl',
        base: 'main', headSha: 'a1b2c3d', additions: 1, deletions: 0, filesCount: 3, status: 'needs_review',
      })
      .returning();
    return pr!;
  }

  it('groups by role and marks only the latest round finding lines (own workspace only)', async () => {
    const app = await makeApp();
    const pr = await insertPr(workspaceId, 'smart-diff-it');
    await pg.handle.db.insert(t.prFiles).values([
      { prId: pr.id, path: 'src/a.ts', additions: 40, deletions: 2 },
      { prId: pr.id, path: 'pnpm-lock.yaml', additions: 300, deletions: 10 },
      { prId: pr.id, path: 'README.md', additions: 3, deletions: 0 },
    ]);

    const agentId = randomUUID();
    const [older] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId, prId: pr.id, agentId, kind: 'review', createdAt: new Date('2026-12-01T10:00:00Z') })
      .returning();
    const [newer] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId, prId: pr.id, agentId, kind: 'review', createdAt: new Date('2026-12-02T10:00:00Z') })
      .returning();
    const finding = (reviewId: string, line: number) => ({
      reviewId, file: 'src/a.ts', startLine: line, endLine: line, severity: 'WARNING', category: 'bug',
      title: 't', rationale: 'r', confidence: 0.8,
    });
    // A review row tagged with ANOTHER workspace must never leak into this one.
    const [strangerWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'stranger' }).returning();
    const [foreignReview] = await pg.handle.db
      .insert(t.reviews)
      .values({ workspaceId: strangerWs!.id, prId: pr.id, agentId: randomUUID(), kind: 'review', createdAt: new Date('2026-12-03T10:00:00Z') })
      .returning();
    await pg.handle.db.insert(t.findings).values([
      finding(older!.id, 5),
      finding(newer!.id, 28),
      finding(newer!.id, 12),
      finding(foreignReview!.id, 99),
    ]);

    const res = await app.inject({ method: 'GET', url: `/pulls/${pr.id}/smart-diff` });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.groups.map((g: { role: string }) => g.role)).toEqual(['core', 'docs', 'boilerplate']);
    expect(body.groups[0].files).toEqual([
      { path: 'src/a.ts', additions: 40, deletions: 2, finding_lines: [12, 28] },
    ]);
    expect(body.groups[2].files[0].path).toBe('pnpm-lock.yaml');
    expect(body.split_suggestion).toEqual({ too_big: false, total_lines: 355, proposed_splits: [] });
    await app.close();
  });

  it('404 for an unknown or foreign PR, 422 for a non-uuid id', async () => {
    const app = await makeApp();
    const [otherWs] = await pg.handle.db.insert(t.workspaces).values({ name: 'other' }).returning();
    const foreign = await insertPr(otherWs!.id, 'smart-diff-foreign');

    expect((await app.inject({ method: 'GET', url: `/pulls/${randomUUID()}/smart-diff` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: `/pulls/${foreign.id}/smart-diff` })).statusCode).toBe(404);
    const bad = await app.inject({ method: 'GET', url: '/pulls/not-a-uuid/smart-diff' });
    expect(bad.statusCode).toBe(422);
    expect(bad.json().error.code).toBe('validation_error');
    await app.close();
  });
});
