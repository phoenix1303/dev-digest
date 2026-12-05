/** Constants for the DiffViewer. */

/** Files with this many or fewer changed lines start expanded. */
export const AUTO_EXPAND_MAX_LINES = 200;

/** Matches a unified-diff hunk header, e.g. `@@ -1,2 +1,3 @@`. */
export const HUNK_HEADER_RE = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Finding severity → the tone shown on its diff line. */
export const SEVERITY_TONE = {
  CRITICAL: "blocker",
  WARNING: "warning",
  SUGGESTION: "suggestion",
} as const;

/** Tone → CSS colour token (same tokens as the FindingCard severity bar). */
export const TONE_COLOR = {
  blocker: "var(--crit)",
  warning: "var(--warn)",
  suggestion: "var(--sugg)",
} as const;
