import { describe, it, expect, vi } from 'vitest';
import { SmartDiffResponse } from '@devdigest/shared';
import { NotFoundError } from '../src/platform/errors.js';
import { SmartDiffService } from '../src/modules/smart-diff/service.js';
import type {
  SmartDiffFindingRef,
  SmartDiffReaderPort,
  SmartDiffReviewRound,
  SmartDiffSourceFile,
} from '../src/modules/smart-diff/types.js';

/** In-memory reader: findings are keyed by review id. */
class FakeReader implements SmartDiffReaderPort {
  listReviewRounds = vi.fn(async (_ws: string, _prId: string): Promise<SmartDiffReviewRound[]> => this.rounds);
  findingRefsForReviews = vi.fn(
    async (_ws: string, ids: string[]): Promise<SmartDiffFindingRef[]> =>
      ids.flatMap((id) => this.findingsByReview[id] ?? []),
  );
  constructor(
    private files: SmartDiffSourceFile[] | undefined,
    private rounds: SmartDiffReviewRound[] = [],
    private findingsByReview: Record<string, SmartDiffFindingRef[]> = {},
  ) {}
  async loadFiles(): Promise<SmartDiffSourceFile[] | undefined> {
    return this.files;
  }
}

const file = (path: string, additions = 1, deletions = 0): SmartDiffSourceFile => ({ path, additions, deletions });
const round = (id: string, agentId: string | null): SmartDiffReviewRound => ({ id, prId: 'pr1', agentId });

describe('SmartDiffService (fake reader, no Docker)', () => {
  it('throws NotFoundError for a PR outside the workspace without reading reviews or findings', async () => {
    const reader = new FakeReader(undefined, [round('r1', 'A')], { r1: [{ file: 'a.ts', startLine: 1 }] });
    const service = new SmartDiffService({ reader });
    await expect(service.get('ws1', 'pr1')).rejects.toBeInstanceOf(NotFoundError);
    expect(reader.listReviewRounds).not.toHaveBeenCalled();
    expect(reader.findingRefsForReviews).not.toHaveBeenCalled();
  });

  it('groups files by role in fixed order, keeps input order, marks finding lines', async () => {
    const reader = new FakeReader(
      [
        file('pnpm-lock.yaml', 300, 20),
        file('src/b.ts', 10, 2),
        file('README.md', 3, 1),
        file('src/a.ts', 40, 0),
        file('package.json', 1, 1),
      ],
      [round('r1', 'A')],
      {
        r1: [
          { file: 'src/a.ts', startLine: 52 },
          { file: 'src/a.ts', startLine: 28 },
          { file: 'src/a.ts', startLine: 52 },
          { file: 'src/other.ts', startLine: 5 },
        ],
      },
    );
    const out = await new SmartDiffService({ reader }).get('ws1', 'pr1');

    // tests group is empty → omitted
    expect(out.groups.map((g) => g.role)).toEqual(['core', 'wiring', 'docs', 'boilerplate']);
    expect(out.groups[0]!.files.map((f) => f.path)).toEqual(['src/b.ts', 'src/a.ts']);
    expect(out.groups.find((g) => g.role === 'boilerplate')!.files.map((f) => f.path)).toEqual([
      'pnpm-lock.yaml',
    ]);
    // sorted, unique, same path only
    expect(out.groups[0]!.files[1]!.finding_lines).toEqual([28, 52]);
    expect(out.groups[0]!.files[0]!.finding_lines).toEqual([]);
    expect(out.split_suggestion).toEqual({
      too_big: false,
      total_lines: 320 + 12 + 4 + 40 + 2,
      proposed_splits: [],
    });
    expect(reader.listReviewRounds).toHaveBeenCalledWith('ws1', 'pr1');
    expect(() => SmartDiffResponse.parse(out)).not.toThrow();
  });

  it('uses only the newest review of each agent (latest round)', async () => {
    const reader = new FakeReader(
      [file('src/a.ts', 10, 0)],
      // newest first: A's newer run, B's only run, A's older run
      [round('a-new', 'A'), round('b', 'B'), round('a-old', 'A')],
      {
        'a-new': [{ file: 'src/a.ts', startLine: 12 }],
        b: [{ file: 'src/a.ts', startLine: 30 }],
        'a-old': [{ file: 'src/a.ts', startLine: 5 }],
      },
    );
    const out = await new SmartDiffService({ reader }).get('ws1', 'pr1');

    expect(reader.findingRefsForReviews).toHaveBeenCalledWith('ws1', ['a-new', 'b']);
    expect(out.groups[0]!.files[0]!.finding_lines).toEqual([12, 30]);
  });

  it('skips the findings lookup when the PR has no reviews', async () => {
    const reader = new FakeReader([file('src/a.ts')]);
    const out = await new SmartDiffService({ reader }).get('ws1', 'pr1');
    expect(reader.findingRefsForReviews).not.toHaveBeenCalled();
    expect(out.groups[0]!.files[0]!.finding_lines).toEqual([]);
  });
});
