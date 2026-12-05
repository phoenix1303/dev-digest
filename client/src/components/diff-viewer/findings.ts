/* Inline-findings support for the DiffViewer (Files changed tab).
   Pure helpers + the API shape the viewer needs. The finding card itself is
   injected by the caller (`renderFinding`), so this shared component never
   imports from a route. */
import type { ReactNode } from "react";
import type { FindingRecord } from "@devdigest/shared";
import { SEVERITY_TONE } from "./constants";

export type FindingTone = "blocker" | "warning" | "suggestion";

/** What the viewer needs to show agent findings inline. */
export interface DiffFindingsApi {
  /** Latest-round findings keyed by file path. */
  byPath: ReadonlyMap<string, FindingRecord[]>;
  renderFinding: (f: FindingRecord) => ReactNode;
}

const TONE_RANK: Record<FindingTone, number> = { blocker: 0, warning: 1, suggestion: 2 };

/** The line key a finding anchors to — findings point at new-file lines. */
export function findingLineKey(f: FindingRecord): string {
  return `RIGHT:${f.start_line}`;
}

/**
 * Split a file's findings into those whose line is rendered in the patch
 * (keyed like comment threads) and "unanchored" ones (line not in the shown
 * diff), so nothing is silently dropped.
 */
export function partitionFindings(
  items: readonly FindingRecord[],
  renderedKeys: Set<string>,
): { matched: Map<string, FindingRecord[]>; unanchored: FindingRecord[] } {
  const matched = new Map<string, FindingRecord[]>();
  const unanchored: FindingRecord[] = [];
  for (const f of items) {
    const key = findingLineKey(f);
    if (renderedKeys.has(key)) matched.set(key, [...(matched.get(key) ?? []), f]);
    else unanchored.push(f);
  }
  return { matched, unanchored };
}

/** The most severe tone among findings (CRITICAL > WARNING > SUGGESTION), or null. */
export function toneFor(items: readonly FindingRecord[]): FindingTone | null {
  let best: FindingTone | null = null;
  for (const f of items) {
    const tone: FindingTone | undefined = SEVERITY_TONE[f.severity];
    if (tone && (best === null || TONE_RANK[tone] < TONE_RANK[best])) best = tone;
  }
  return best;
}
