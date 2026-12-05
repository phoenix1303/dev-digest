import type { CSSProperties } from "react";

/** Layout for one Smart Diff role group (header + its DiffViewer). */
export const s = {
  group: { display: "flex", flexDirection: "column", gap: 8 } satisfies CSSProperties,
  header: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    width: "100%",
    padding: "6px 2px",
    background: "transparent",
    border: "none",
    cursor: "pointer",
    color: "var(--text-primary)",
    textAlign: "left",
    font: "inherit",
  } satisfies CSSProperties,
  label: { fontSize: 13, fontWeight: 600 } satisfies CSSProperties,
  hint: { fontSize: 12.5, color: "var(--text-muted)" } satisfies CSSProperties,
  right: { marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 10, fontSize: 12 } satisfies CSSProperties,
  findings: { color: "var(--crit)", fontWeight: 600 } satisfies CSSProperties,
  count: { color: "var(--text-muted)" } satisfies CSSProperties,
} as const;

/** Small square in the role colour. */
export function squareFor(color: string): CSSProperties {
  return { width: 9, height: 9, borderRadius: 2, background: color, flexShrink: 0 };
}

/** Chevron rotates 90deg when the group is open. */
export function chevronFor(open: boolean): CSSProperties {
  return { color: "var(--text-muted)", transform: open ? "rotate(90deg)" : "none", transition: "transform .12s" };
}
