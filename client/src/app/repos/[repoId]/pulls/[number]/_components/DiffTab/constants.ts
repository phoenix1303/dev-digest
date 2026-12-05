/** Constants for the Files changed tab (Smart Diff). */
import type { SmartDiffRole } from "@devdigest/shared";

/** Local mirror of the server's fixed group order (type-only import — see client INSIGHTS). */
export const SMART_DIFF_ROLE_ORDER = [
  "core",
  "tests",
  "wiring",
  "docs",
  "boilerplate",
] as const satisfies readonly SmartDiffRole[];

/** Groups that start folded: skim-only content. */
export const COLLAPSED_BY_DEFAULT: ReadonlySet<SmartDiffRole> = new Set<SmartDiffRole>(["docs", "boilerplate"]);

/** Role → colour token of the group's square marker. */
export const ROLE_COLOR = {
  core: "var(--accent)",
  tests: "var(--ok)",
  wiring: "var(--warn)",
  docs: "var(--info)",
  boilerplate: "var(--text-muted)",
} as const satisfies Record<SmartDiffRole, string>;

/** Smart order = grouped by role; original = flat GitHub order. */
export type DiffOrder = "smart" | "original";
