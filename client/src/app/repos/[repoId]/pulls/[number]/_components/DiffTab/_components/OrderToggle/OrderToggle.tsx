/* OrderToggle — Smart order (grouped by role) vs Original order (flat GitHub order). */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Button } from "@devdigest/ui";
import type { DiffOrder } from "../../constants";

const toggleStyle: React.CSSProperties = { display: "inline-flex", gap: 4 };

export function OrderToggle({ order, onChange }: { order: DiffOrder; onChange: (next: DiffOrder) => void }) {
  const t = useTranslations("prReview.smartDiff");
  return (
    <div role="group" aria-label={t("orderToggle")} style={toggleStyle}>
      <Button
        kind="tertiary"
        size="sm"
        active={order === "smart"}
        aria-pressed={order === "smart"}
        onClick={() => onChange("smart")}
      >
        {t("smartOrder")}
      </Button>
      <Button
        kind="tertiary"
        size="sm"
        active={order === "original"}
        aria-pressed={order === "original"}
        onClick={() => onChange("original")}
      >
        {t("originalOrder")}
      </Button>
    </div>
  );
}
