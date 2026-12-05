import { describe, it, expect } from "vitest";
import type { FindingRecord } from "@devdigest/shared";
import { findingLineKey, partitionFindings, toneFor } from "./findings";

const finding = (id: string, severity: FindingRecord["severity"], line: number): FindingRecord => ({
  id,
  severity,
  category: "bug",
  title: `t-${id}`,
  file: "src/a.ts",
  start_line: line,
  end_line: line,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
});

describe("diff-viewer findings helpers", () => {
  it("partitionFindings splits rendered lines from lines outside the patch", () => {
    const a = finding("a", "WARNING", 28);
    const b = finding("b", "CRITICAL", 28);
    const c = finding("c", "SUGGESTION", 400);
    const { matched, unanchored } = partitionFindings([a, b, c], new Set(["RIGHT:28", "LEFT:27"]));
    expect(findingLineKey(a)).toBe("RIGHT:28");
    expect(matched.get("RIGHT:28")).toEqual([a, b]);
    expect(matched.size).toBe(1);
    expect(unanchored).toEqual([c]);
  });

  it("toneFor picks the most severe tone", () => {
    expect(toneFor([])).toBeNull();
    expect(
      toneFor([finding("a", "SUGGESTION", 1), finding("b", "CRITICAL", 1), finding("c", "WARNING", 1)]),
    ).toBe("blocker");
    expect(toneFor([finding("a", "SUGGESTION", 1), finding("b", "WARNING", 1)])).toBe("warning");
    expect(toneFor([finding("a", "SUGGESTION", 1)])).toBe("suggestion");
  });
});
