import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { FindingRecord, PrFile } from "@devdigest/shared";
import shell from "../../../../messages/en/shell.json";
import type { DiffFindingsApi } from "../findings";
import { FileCard } from "./FileCard";

afterEach(cleanup);

const FILE: PrFile = {
  path: "src/rate-limit.ts",
  additions: 2,
  deletions: 0,
  patch: "@@ -26,2 +26,4 @@\n const a = 1;\n const b = 2;\n+const limit = 100;\n+redis.incr(key);",
};

const finding = (over: Partial<FindingRecord>): FindingRecord => ({
  id: "f1",
  severity: "CRITICAL",
  category: "bug",
  title: "Missing TTL on the counter",
  file: FILE.path,
  start_line: 28,
  end_line: 28,
  rationale: "The key never expires.",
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

function api(items: FindingRecord[]): DiffFindingsApi {
  return {
    byPath: new Map([[FILE.path, items]]),
    renderFinding: (f) => (
      <div>
        {f.title}: {f.rationale}
      </div>
    ),
  };
}

function renderCard(findings?: DiffFindingsApi) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ shell }}>
      <FileCard file={FILE} findings={findings} />
    </NextIntlClientProvider>,
  );
}

describe("FileCard inline findings", () => {
  it("shows no dot or tag without findings", () => {
    renderCard();
    expect(screen.getByText("src/rate-limit.ts")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: "Has agent findings" })).not.toBeInTheDocument();
    expect(screen.queryByText("blocker")).not.toBeInTheDocument();
  });

  it("renders a CRITICAL finding under its line with a dot and a blocker tag", () => {
    renderCard(api([finding({})]));
    expect(screen.getByRole("img", { name: "Has agent findings" })).toBeInTheDocument();
    expect(screen.getByText("Missing TTL on the counter: The key never expires.")).toBeInTheDocument();
    expect(screen.getByText("blocker")).toBeInTheDocument();
    expect(screen.queryByText(/outside the shown diff/)).not.toBeInTheDocument();
  });

  it("lists a finding outside the patch under the 'outside the shown diff' block", () => {
    renderCard(api([finding({ id: "f2", start_line: 400, title: "Elsewhere", severity: "WARNING" })]));
    const title = screen.getByText("1 finding outside the shown diff");
    expect(within(title.parentElement!).getByText("Elsewhere: The key never expires.")).toBeInTheDocument();
    expect(screen.queryByText("warning")).not.toBeInTheDocument();
  });
});
