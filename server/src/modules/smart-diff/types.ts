import type { ReviewRoundRow } from '../pulls/index.js';

/**
 * Smart Diff module (M3) — domain types and ports (rings 1–2). No Drizzle, no
 * Fastify: the service depends only on these; `repository.ts` implements the
 * reader port and `routes.ts` wires it.
 */

/** A changed file of the PR, in stored order. */
export interface SmartDiffSourceFile {
  path: string;
  additions: number;
  deletions: number;
}

/** Where a latest-round finding points. */
export interface SmartDiffFindingRef {
  file: string;
  startLine: number;
}

/** One kind='review' review: the input of the latest-round rule (pulls). */
export type SmartDiffReviewRound = ReviewRoundRow;

/** Read-only, workspace-scoped loader of what Smart Diff needs from a PR. */
export interface SmartDiffReaderPort {
  /** undefined when the PR is not in the workspace */
  loadFiles(workspaceId: string, prId: string): Promise<SmartDiffSourceFile[] | undefined>;
  /** kind='review' reviews of the PR in the workspace, NEWEST FIRST. */
  listReviewRounds(workspaceId: string, prId: string): Promise<SmartDiffReviewRound[]>;
  /** Finding locations of the given reviews (workspace-scoped). */
  findingRefsForReviews(workspaceId: string, reviewIds: string[]): Promise<SmartDiffFindingRef[]>;
}

export interface SmartDiffServiceDeps {
  reader: SmartDiffReaderPort;
}
