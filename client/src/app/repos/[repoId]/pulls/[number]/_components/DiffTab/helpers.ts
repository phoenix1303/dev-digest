/** Pure helpers for the Files changed tab (Smart Diff). */
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff, SmartDiffRole } from "@devdigest/shared";
import { SMART_DIFF_ROLE_ORDER } from "./constants";

export interface RoleGroupData {
  role: SmartDiffRole;
  files: PrFile[];
  /** Files of this group that carry at least one latest-round finding. */
  filesWithFindings: number;
}

/**
 * Findings of the PR's latest review round: the newest `kind="review"` review
 * of each agent (reviews without an agent form one group). Same rule as the
 * server's Smart Diff / PR-list findings.
 * @param reviews newest first (as returned by GET /pulls/:id/reviews)
 */
export function latestRoundFindings(reviews: readonly ReviewRecord[]): FindingRecord[] {
  const seen = new Set<string>();
  const latest: ReviewRecord[] = [];
  for (const r of reviews) {
    if (r.kind !== "review") continue;
    const key = r.agent_id ?? "-";
    if (seen.has(key)) continue;
    seen.add(key);
    latest.push(r);
  }
  return latest.flatMap((r) => r.findings);
}

/** Findings keyed by file path. */
export function groupFindingsByPath(findings: readonly FindingRecord[]): Map<string, FindingRecord[]> {
  const byPath = new Map<string, FindingRecord[]>();
  for (const f of findings) byPath.set(f.file, [...(byPath.get(f.file) ?? []), f]);
  return byPath;
}

/**
 * Group the PR's files (GitHub order) by the role the server assigned; a file
 * the Smart Diff doesn't know falls into core. Fixed role order, empty groups
 * dropped.
 */
export function groupFilesByRole(files: readonly PrFile[], smart: SmartDiff): RoleGroupData[] {
  const roleByPath = new Map<string, SmartDiffRole>();
  const findingFiles = new Set<string>();
  for (const g of smart.groups) {
    for (const f of g.files) {
      roleByPath.set(f.path, g.role);
      if (f.finding_lines.length > 0) findingFiles.add(f.path);
    }
  }
  const byRole = new Map<SmartDiffRole, PrFile[]>();
  for (const f of files) {
    const role = roleByPath.get(f.path) ?? "core";
    byRole.set(role, [...(byRole.get(role) ?? []), f]);
  }
  return SMART_DIFF_ROLE_ORDER.flatMap((role) => {
    const groupFiles = byRole.get(role) ?? [];
    if (groupFiles.length === 0) return [];
    return [{ role, files: groupFiles, filesWithFindings: groupFiles.filter((f) => findingFiles.has(f.path)).length }];
  });
}
