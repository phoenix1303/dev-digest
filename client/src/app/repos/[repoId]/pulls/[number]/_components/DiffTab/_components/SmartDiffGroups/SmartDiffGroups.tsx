/* SmartDiffGroups — the Files changed tab in smart order: one RoleGroup per role. */
"use client";

import React from "react";
import type { DiffCommentApi, DiffFindingsApi } from "@/components/diff-viewer";
import type { RoleGroupData } from "../../helpers";
import { RoleGroup } from "../RoleGroup";

const listStyle: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 14 };

export function SmartDiffGroups({
  groups,
  commenting,
  findings,
}: {
  groups: RoleGroupData[];
  commenting?: DiffCommentApi;
  findings?: DiffFindingsApi;
}) {
  return (
    <div style={listStyle}>
      {groups.map((g) => (
        <RoleGroup key={g.role} group={g} commenting={commenting} findings={findings} />
      ))}
    </div>
  );
}
