import { describe, it, expect } from "vitest";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import { groupFilesByRole, groupFindingsByPath, latestRoundFindings } from "./helpers";

const finding = (id: string, file: string, line = 1): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: id,
  file,
  start_line: line,
  end_line: line,
  rationale: "r",
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r",
  accepted_at: null,
  dismissed_at: null,
});

const review = (id: string, agent: string | null, findings: FindingRecord[], kind: ReviewRecord["kind"] = "review"): ReviewRecord => ({
  id,
  pr_id: "pr1",
  agent_id: agent,
  run_id: null,
  kind,
  verdict: null,
  summary: null,
  score: null,
  model: null,
  created_at: "2026-12-01T00:00:00Z",
  findings,
});

const file = (path: string): PrFile => ({ path, additions: 1, deletions: 0, patch: null });

describe("DiffTab helpers", () => {
  it("latestRoundFindings keeps the newest review per agent and ignores summaries", () => {
    const out = latestRoundFindings([
      review("s", null, [finding("summary", "a.ts")], "summary"),
      review("a2", "A", [finding("a-new", "a.ts")]),
      review("n2", null, [finding("null-new", "a.ts")]),
      review("b1", "B", [finding("b", "b.ts")]),
      review("a1", "A", [finding("a-old", "a.ts")]),
      review("n1", null, [finding("null-old", "a.ts")]),
    ]);
    expect(out.map((f) => f.id)).toEqual(["a-new", "null-new", "b"]);
    expect([...groupFindingsByPath(out).keys()]).toEqual(["a.ts", "b.ts"]);
    expect(groupFindingsByPath(out).get("a.ts")!.map((f) => f.id)).toEqual(["a-new", "null-new"]);
  });

  it("groupFilesByRole: fixed order, empty groups omitted, GitHub order kept, unknown → core", () => {
    const smart: SmartDiff = {
      groups: [
        { role: "core", files: [{ path: "src/a.ts", additions: 1, deletions: 0, finding_lines: [3] }, { path: "src/b.ts", additions: 1, deletions: 0, finding_lines: [] }] },
        { role: "docs", files: [{ path: "README.md", additions: 1, deletions: 0, finding_lines: [1] }] },
        { role: "boilerplate", files: [{ path: "pnpm-lock.yaml", additions: 1, deletions: 0, finding_lines: [] }] },
      ],
      split_suggestion: { too_big: false, total_lines: 4, proposed_splits: [] },
    };
    const groups = groupFilesByRole(
      [file("pnpm-lock.yaml"), file("src/b.ts"), file("README.md"), file("src/new.ts"), file("src/a.ts")],
      smart,
    );
    expect(groups.map((g) => g.role)).toEqual(["core", "docs", "boilerplate"]);
    expect(groups[0]!.files.map((f) => f.path)).toEqual(["src/b.ts", "src/new.ts", "src/a.ts"]);
    expect(groups.map((g) => g.filesWithFindings)).toEqual([1, 1, 0]);
  });
});
