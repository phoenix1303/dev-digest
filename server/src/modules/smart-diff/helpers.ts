import type { SmartDiff, SmartDiffFile, SmartDiffRole } from '@devdigest/shared';
import { classifyFile } from './classify.js';
import { SMART_DIFF_ROLE_ORDER } from './constants.js';
import type { SmartDiffFindingRef, SmartDiffSourceFile } from './types.js';

/**
 * Build the Smart Diff from a PR's files and its latest-round findings.
 * Groups follow SMART_DIFF_ROLE_ORDER, empty groups are omitted and files keep
 * their input order inside a group. `split_suggestion` is a stub for now.
 */
export function buildSmartDiff(
  files: readonly SmartDiffSourceFile[],
  findings: readonly SmartDiffFindingRef[],
): SmartDiff {
  const linesByPath = new Map<string, Set<number>>();
  for (const f of findings) {
    const set = linesByPath.get(f.file) ?? new Set<number>();
    set.add(f.startLine);
    linesByPath.set(f.file, set);
  }

  const byRole = new Map<SmartDiffRole, SmartDiffFile[]>();
  let totalLines = 0;
  for (const file of files) {
    totalLines += file.additions + file.deletions;
    const role = classifyFile(file.path);
    const entry: SmartDiffFile = {
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      finding_lines: [...(linesByPath.get(file.path) ?? [])].sort((a, b) => a - b),
    };
    byRole.set(role, [...(byRole.get(role) ?? []), entry]);
  }

  return {
    groups: SMART_DIFF_ROLE_ORDER.flatMap((role) => {
      const groupFiles = byRole.get(role);
      return groupFiles && groupFiles.length > 0 ? [{ role, files: groupFiles }] : [];
    }),
    split_suggestion: { too_big: false, total_lines: totalLines, proposed_splits: [] },
  };
}
