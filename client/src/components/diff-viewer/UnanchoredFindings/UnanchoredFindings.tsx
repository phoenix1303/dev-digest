/* UnanchoredFindings — agent findings of a file whose line is not in the shown
   patch (e.g. a deleted line or outside the hunks), listed above the code so
   nothing is silently dropped. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import type { FindingRecord } from "@devdigest/shared";
import { cs } from "../comments";
import type { DiffFindingsApi } from "../findings";

export function UnanchoredFindings({
  items,
  renderFinding,
}: {
  items: FindingRecord[];
  renderFinding: DiffFindingsApi["renderFinding"];
}) {
  const t = useTranslations("shell");
  if (items.length === 0) return null;
  return (
    <div style={cs.outdatedWrap}>
      <span style={cs.outdatedTitle}>
        {t("diffViewer.unanchoredFindingsTitle", { count: items.length })}
      </span>
      {items.map((f) => (
        <React.Fragment key={f.id}>{renderFinding(f)}</React.Fragment>
      ))}
    </div>
  );
}
