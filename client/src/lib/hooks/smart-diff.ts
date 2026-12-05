/* hooks/smart-diff.ts — React Query hooks for the M3 Smart Diff: the PR's
   changed files grouped by role + latest-round finding lines.
   Components never call `api` directly. */
"use client";

import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "./keys";
import { api } from "../api";
import type { SmartDiffResponse } from "@devdigest/shared";

/** The PR's Smart Diff (role groups in fixed order). */
export function useSmartDiff(prId: string | null | undefined) {
  return useQuery({
    queryKey: queryKeys.smartDiff(prId),
    queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`),
    enabled: !!prId,
  });
}

/** Refetch a PR's Smart Diff — a finished review run changes its finding lines. */
export function useInvalidateSmartDiff(prId: string | null | undefined) {
  const qc = useQueryClient();
  return React.useCallback(() => {
    if (prId) qc.invalidateQueries({ queryKey: queryKeys.smartDiff(prId) });
  }, [qc, prId]);
}
