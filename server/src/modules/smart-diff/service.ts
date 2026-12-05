import type { SmartDiff } from '@devdigest/shared';
import { NotFoundError } from '../../platform/errors.js';
import { latestRoundReviewIds } from '../pulls/index.js';
import { buildSmartDiff } from './helpers.js';
import type { SmartDiffServiceDeps } from './types.js';

/**
 * M3 — Smart Diff. Groups a PR's changed files by role (core → tests → wiring
 * → docs → boilerplate) and marks the lines that carry latest-round findings
 * (newest review per agent — the same rule as the PR-list findings column).
 * No LLM call.
 */
export class SmartDiffService {
  constructor(private deps: SmartDiffServiceDeps) {}

  async get(workspaceId: string, prId: string): Promise<SmartDiff> {
    const { reader } = this.deps;
    const files = await reader.loadFiles(workspaceId, prId);
    if (files === undefined) throw new NotFoundError('Pull request not found');
    const rounds = await reader.listReviewRounds(workspaceId, prId);
    const reviewIds = latestRoundReviewIds(rounds).get(prId) ?? [];
    const findings = reviewIds.length > 0 ? await reader.findingRefsForReviews(workspaceId, reviewIds) : [];
    return buildSmartDiff(files, findings);
  }
}
