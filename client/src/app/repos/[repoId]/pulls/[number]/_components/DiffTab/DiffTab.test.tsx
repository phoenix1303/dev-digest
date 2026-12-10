import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile, ReviewRecord, SmartDiff } from "@devdigest/shared";
import prReview from "../../../../../../../../messages/en/prReview.json";
import shell from "../../../../../../../../messages/en/shell.json";
import { DiffTab } from "./DiffTab";

const mutate = vi.fn();
const state: { reviews: ReviewRecord[]; smart: SmartDiff | undefined } = { reviews: [], smart: undefined };

vi.mock("@/lib/hooks/reviews", () => ({
  usePrComments: () => ({ data: [] }),
  useCreatePrComment: () => ({ isPending: false, mutateAsync: vi.fn() }),
  usePrReviews: () => ({ data: state.reviews }),
  useFindingAction: () => ({ mutate, isPending: false }),
}));
vi.mock("@/lib/hooks/smart-diff", () => ({
  useSmartDiff: () => ({ data: state.smart }),
}));

afterEach(cleanup);
beforeEach(() => mutate.mockReset());

const PATCH_28 = "@@ -26,2 +26,4 @@\n const a = 1;\n const b = 2;\n+const limit = 100;\n+redis.incr(key);";

// GitHub order deliberately differs from role order.
const FILES: PrFile[] = [
  { path: "pnpm-lock.yaml", additions: 300, deletions: 10, patch: "@@ -1 +1 @@\n-a\n+b" },
  { path: "README.md", additions: 3, deletions: 0, patch: "@@ -0,0 +1 @@\n+# Docs" },
  { path: "src/rate-limit.ts", additions: 2, deletions: 0, patch: PATCH_28 },
  { path: "src/rate-limit.test.ts", additions: 5, deletions: 0, patch: "@@ -0,0 +1 @@\n+it()" },
  { path: "package.json", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-x\n+y" },
  { path: "src/redis.ts", additions: 4, deletions: 0, patch: "@@ -0,0 +1 @@\n+export {}" },
];

const sd = (path: string, finding_lines: number[] = []) => {
  const f = FILES.find((x) => x.path === path)!;
  return { path, additions: f.additions, deletions: f.deletions, finding_lines };
};

const SMART: SmartDiff = {
  groups: [
    { role: "core", files: [sd("src/rate-limit.ts", [28]), sd("src/redis.ts", [1, 2])] },
    { role: "tests", files: [sd("src/rate-limit.test.ts")] },
    { role: "wiring", files: [sd("package.json")] },
    { role: "docs", files: [sd("README.md")] },
    { role: "boilerplate", files: [sd("pnpm-lock.yaml")] },
  ],
  split_suggestion: { too_big: false, total_lines: 326, proposed_splits: [] },
};

const finding = (id: string, file: string, line: number, over: Partial<FindingRecord> = {}): FindingRecord => ({
  id,
  severity: "WARNING",
  category: "bug",
  title: `Finding ${id}`,
  file,
  start_line: line,
  end_line: line,
  rationale: `Rationale ${id}`,
  suggestion: null,
  confidence: 0.9,
  kind: "finding",
  trifecta_components: null,
  evidence: null,
  review_id: "r1",
  accepted_at: null,
  dismissed_at: null,
  ...over,
});

const review = (findings: FindingRecord[]): ReviewRecord => ({
  id: "r1",
  pr_id: "pr1",
  agent_id: "agent-1",
  run_id: null,
  kind: "review",
  verdict: null,
  summary: null,
  score: null,
  model: null,
  created_at: "2026-12-01T00:00:00Z",
  findings,
});

function renderTab() {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview, shell }}>
      <DiffTab prId="pr1" filesCount={FILES.length} files={FILES} repoFullName="acme/api" headSha="a1b2c3d" />
    </NextIntlClientProvider>,
  );
}

const pathsInDom = () =>
  screen
    .getAllByText((_, el) => el?.tagName === "SPAN" && FILES.some((f) => f.path === el.textContent))
    .map((el) => el.textContent);

describe("DiffTab (Smart Diff)", () => {
  it("groups files by role, folds docs/boilerplate, and switches to original order", () => {
    state.smart = SMART;
    state.reviews = [
      review([
        finding("1", "src/rate-limit.ts", 400),
        finding("2", "src/rate-limit.ts", 401),
        finding("3", "src/redis.ts", 500),
        finding("4", "src/redis.ts", 501),
        finding("5", "src/redis.ts", 502),
      ]),
    ];
    renderTab();

    const headers = screen.getAllByRole("button", { expanded: true }).concat(
      screen.getAllByRole("button", { expanded: false }),
    );
    expect(headers).toHaveLength(5);
    const labels = ["Core", "Tests", "Wiring", "Docs", "Boilerplate"];
    const ordered = screen.getAllByText((_, el) => el?.tagName === "SPAN" && labels.includes(el.textContent ?? ""));
    expect(ordered.map((el) => el.textContent)).toEqual(labels);
    expect(screen.getByText("The substance of the change — review closely")).toBeInTheDocument();
    expect(screen.getByText("Verifies the change")).toBeInTheDocument();
    expect(screen.getByText("Hooks the core into the app")).toBeInTheDocument();
    expect(screen.getByText("Explains the change — skim")).toBeInTheDocument();
    expect(screen.getByText("Generated / mechanical — skim")).toBeInTheDocument();

    // core/tests/wiring open, docs/boilerplate collapsed
    expect(screen.getByRole("button", { name: /Docs/ })).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByRole("button", { name: /Boilerplate/ })).toHaveAttribute("aria-expanded", "false");
    expect(pathsInDom()).toEqual(["src/rate-limit.ts", "src/redis.ts", "src/rate-limit.test.ts", "package.json"]);

    // 2 core files carry 5 findings → "● 2"; no counter on groups without findings
    const core = screen.getByRole("button", { name: /Core/ });
    expect(within(core).getByText("● 2")).toHaveAttribute("title", "2 files with findings");
    expect(within(core).getByText("2 files")).toBeInTheDocument();
    expect(within(screen.getByRole("button", { name: /Tests/ })).queryByText(/●/)).not.toBeInTheDocument();

    // expanding docs reveals its file
    fireEvent.click(screen.getByRole("button", { name: /Docs/ }));
    expect(screen.getByText("README.md")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.getByRole("button", { name: "Original order" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Core")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { expanded: false })).not.toBeInTheDocument();
    expect(pathsInDom()).toEqual(FILES.map((f) => f.path));
  });

  it("renders a CRITICAL finding inline under its line and accepts it", () => {
    state.smart = SMART;
    state.reviews = [review([finding("crit", "src/rate-limit.ts", 28, { severity: "CRITICAL" })])];
    renderTab();

    expect(screen.getByText("Finding crit")).toBeInTheDocument();
    expect(screen.getByText("Rationale crit")).toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "Has agent findings" })).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: /Accept/ }));
    expect(mutate).toHaveBeenCalledWith({ findingId: "crit", action: "accept", prId: "pr1" });
  });

  it("shows findings by default and hides/restores them with the findings toggle", () => {
    state.smart = SMART;
    state.reviews = [
      review([finding("crit", "src/rate-limit.ts", 28, { severity: "CRITICAL" }), finding("2", "src/redis.ts", 500)]),
    ];
    renderTab();

    expect(screen.getByText("Finding crit")).toBeInTheDocument();
    expect(screen.getAllByRole("img", { name: "Has agent findings" })).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Hide findings (2)" }));
    expect(screen.queryByText("Finding crit")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Has agent findings" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Show findings (2)" })).toHaveAttribute("aria-pressed", "true");

    // the choice survives switching file order
    fireEvent.click(screen.getByRole("button", { name: "Original order" }));
    expect(screen.queryByText("Finding crit")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Show findings (2)" }));
    expect(screen.getByText("Finding crit")).toBeInTheDocument();
  });

  it("offers no findings toggle when the PR has no findings", () => {
    state.smart = SMART;
    state.reviews = [];
    renderTab();
    expect(screen.queryByRole("button", { name: /findings/i })).not.toBeInTheDocument();
  });
});
