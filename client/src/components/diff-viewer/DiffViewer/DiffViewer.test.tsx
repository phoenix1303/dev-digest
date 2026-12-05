import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { PrFile } from "@devdigest/shared";
import shell from "../../../../messages/en/shell.json";
import { fileKeys } from "../helpers";
import { DiffViewer } from "./DiffViewer";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// A regular file turned into a symlink: GitHub lists the same path twice —
// the deletion of the old file and the addition of the link.
const TYPE_CHANGE: PrFile[] = [
  { path: "CLAUDE.md", additions: 0, deletions: 2, patch: "@@ -1,2 +0,0 @@\n-# Old\n-text" },
  { path: "CLAUDE.md", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+AGENTS.md" },
  { path: "src/a.ts", additions: 1, deletions: 0, patch: "@@ -0,0 +1 @@\n+export {};" },
];

describe("fileKeys", () => {
  it("keeps unique paths as-is and suffixes repeats", () => {
    expect(fileKeys(TYPE_CHANGE)).toEqual(["CLAUDE.md", "CLAUDE.md#2", "src/a.ts"]);
  });
});

describe("DiffViewer", () => {
  it("renders both entries of a type-changed file without a duplicate-key warning", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <NextIntlClientProvider locale="en" messages={{ shell }}>
        <DiffViewer files={TYPE_CHANGE} />
      </NextIntlClientProvider>,
    );
    expect(screen.getAllByText("CLAUDE.md")).toHaveLength(2);
    expect(error).not.toHaveBeenCalled();
  });
});
