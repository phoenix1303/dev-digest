import { and, desc, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import * as t from '../../db/schema.js';
import type {
  SmartDiffFindingRef,
  SmartDiffReaderPort,
  SmartDiffReviewRound,
  SmartDiffSourceFile,
} from './types.js';

/**
 * Read-only loader for Smart Diff: the PR's files, its review rounds and the
 * finding locations of given reviews. Every query is scoped by workspaceId.
 * Owns no table; the latest-round rule lives in the service.
 */
export class SmartDiffReader implements SmartDiffReaderPort {
  constructor(private db: Db) {}

  async loadFiles(workspaceId: string, prId: string): Promise<SmartDiffSourceFile[] | undefined> {
    const [pr] = await this.db
      .select({ id: t.pullRequests.id })
      .from(t.pullRequests)
      .where(and(eq(t.pullRequests.workspaceId, workspaceId), eq(t.pullRequests.id, prId)));
    if (!pr) return undefined;
    return this.db
      .select({ path: t.prFiles.path, additions: t.prFiles.additions, deletions: t.prFiles.deletions })
      .from(t.prFiles)
      .where(eq(t.prFiles.prId, prId));
  }

  async listReviewRounds(workspaceId: string, prId: string): Promise<SmartDiffReviewRound[]> {
    return this.db
      .select({ id: t.reviews.id, prId: t.reviews.prId, agentId: t.reviews.agentId })
      .from(t.reviews)
      .where(
        and(
          eq(t.reviews.workspaceId, workspaceId),
          eq(t.reviews.prId, prId),
          eq(t.reviews.kind, 'review'),
        ),
      )
      .orderBy(desc(t.reviews.createdAt));
  }

  async findingRefsForReviews(workspaceId: string, reviewIds: string[]): Promise<SmartDiffFindingRef[]> {
    if (reviewIds.length === 0) return [];
    return this.db
      .select({ file: t.findings.file, startLine: t.findings.startLine })
      .from(t.findings)
      .innerJoin(t.reviews, eq(t.reviews.id, t.findings.reviewId))
      .where(and(eq(t.reviews.workspaceId, workspaceId), inArray(t.findings.reviewId, reviewIds)));
  }
}
