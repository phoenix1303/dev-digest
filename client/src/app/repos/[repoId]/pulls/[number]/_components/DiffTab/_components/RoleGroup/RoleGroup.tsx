/* RoleGroup — one Smart Diff role (core/tests/wiring/docs/boilerplate): a
   collapsible header (label, hint, files-with-findings, file count) over the
   group's files rendered by the shared DiffViewer. */
"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { Icon } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi } from "@/components/diff-viewer";
import { COLLAPSED_BY_DEFAULT, ROLE_COLOR } from "../../constants";
import type { RoleGroupData } from "../../helpers";
import { s, squareFor, chevronFor } from "./styles";

export function RoleGroup({
  group,
  commenting,
  findings,
}: {
  group: RoleGroupData;
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
}) {
  const t = useTranslations("prReview.smartDiff");
  const [open, setOpen] = React.useState(!COLLAPSED_BY_DEFAULT.has(group.role));
  const withFindings = group.filesWithFindings;

  return (
    <div style={s.group}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} style={s.header}>
        <Icon.ChevronRight size={13} style={chevronFor(open)} />
        <span style={squareFor(ROLE_COLOR[group.role])} />
        <span style={s.label}>{t(`${group.role}Label`)}</span>
        <span style={s.hint}>{t(`${group.role}Hint`)}</span>
        <span style={s.right}>
          {withFindings > 0 && (
            <span style={s.findings} title={t("filesWithFindingsLabel", { count: withFindings })}>
              {t("filesWithFindings", { count: withFindings })}
            </span>
          )}
          <span style={s.count}>{t("filesCount", { count: group.files.length })}</span>
        </span>
      </button>
      {open && <DiffViewer files={group.files} commenting={commenting} findings={findings} />}
    </div>
  );
}
