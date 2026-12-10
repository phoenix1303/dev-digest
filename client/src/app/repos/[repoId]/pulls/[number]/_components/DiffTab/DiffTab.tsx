"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { SectionLabel, Button } from "@devdigest/ui";
import { DiffViewer, type DiffCommentApi, type DiffFindingsApi } from "@/components/diff-viewer";
import { usePrComments, useCreatePrComment, usePrReviews, useFindingAction } from "@/lib/hooks/reviews";
import { useSmartDiff } from "@/lib/hooks/smart-diff";
import { notify } from "@/lib/toast";
import type { PrFile } from "@devdigest/shared";
import { FindingCard } from "../FindingCard";
import type { DiffOrder } from "./constants";
import { groupFilesByRole, groupFindingsByPath, latestRoundFindings } from "./helpers";
import { OrderToggle } from "./_components/OrderToggle";
import { SmartDiffGroups } from "./_components/SmartDiffGroups";

interface DiffTabProps {
  prId: string | null;
  filesCount: number;
  files: PrFile[];
  /** Inline commenting is offered only on open PRs (GitHub rejects otherwise). */
  canComment?: boolean;
  /** "owner/repo" + head SHA → GitHub deep-links on inline finding cards. */
  repoFullName?: string | null;
  headSha?: string | null;
}

const headerRight: React.CSSProperties = { display: "inline-flex", alignItems: "center", gap: 8 };
const statAdd: React.CSSProperties = { color: "var(--code-add-text)" };
const statDel: React.CSSProperties = { color: "var(--code-del-text)" };

export function DiffTab({ prId, filesCount, files, canComment, repoFullName, headSha }: DiffTabProps) {
  const t = useTranslations("prReview.smartDiff");
  const { data: comments } = usePrComments(prId);
  const create = useCreatePrComment(prId);
  const { data: smart } = useSmartDiff(prId);
  const { data: reviews } = usePrReviews(prId);
  const action = useFindingAction();
  // Comments start hidden so the diff is clean by default — toggle to reveal.
  const [showComments, setShowComments] = React.useState(false);
  const [order, setOrder] = React.useState<DiffOrder>("smart");
  // Agent findings start visible — toggle to hide them for a clean read of the diff.
  const [showFindings, setShowFindings] = React.useState(true);

  const commentCount = comments?.length ?? 0;
  const additions = files.reduce((n, f) => n + f.additions, 0);
  const deletions = files.reduce((n, f) => n + f.deletions, 0);

  const latestFindings = React.useMemo(() => latestRoundFindings(reviews ?? []), [reviews]);
  const findingsByPath = React.useMemo(() => groupFindingsByPath(latestFindings), [latestFindings]);
  const findingCount = latestFindings.length;

  const findings: DiffFindingsApi = {
    byPath: findingsByPath,
    renderFinding: (f) => (
      <FindingCard
        key={f.id}
        f={f}
        defaultExpanded
        pending={action.isPending}
        repoFullName={repoFullName}
        headSha={headSha}
        onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId ?? undefined })}
      />
    ),
  };

  // Hidden findings = no findings API at all: the viewer then drops inline cards,
  // line bars, file dots and the group counters in one go.
  const visibleFindings = showFindings ? findings : undefined;

  const commenting: DiffCommentApi = {
    comments: comments ?? [],
    canComment: !!canComment && !!prId,
    showComments,
    posting: create.isPending,
    onSubmit: async (input) => {
      try {
        const res = await create.mutateAsync(input);
        setShowComments(true); // a just-posted comment shouldn't stay hidden
        return res;
      } catch (err) {
        notify.error(err instanceof Error ? err.message : t("commentPostError"));
        throw err;
      }
    },
  };

  return (
    <section>
      <SectionLabel
        icon="Code"
        right={
          <span style={headerRight}>
            {commentCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showComments ? "EyeOff" : "Eye"}
                onClick={() => setShowComments((v) => !v)}
              >
                {showComments
                  ? t("hideComments", { count: commentCount })
                  : t("showComments", { count: commentCount })}
              </Button>
            )}
            <OrderToggle order={order} onChange={setOrder} />
            {findingCount > 0 && (
              <Button
                kind="ghost"
                size="sm"
                icon={showFindings ? "EyeOff" : "Eye"}
                aria-pressed={!showFindings}
                onClick={() => setShowFindings((v) => !v)}
              >
                {showFindings
                  ? t("hideFindings", { count: findingCount })
                  : t("showFindings", { count: findingCount })}
              </Button>
            )}
          </span>
        }
      >
        {t("title", { count: filesCount })}{" "}
        <span className="mono tnum">
          <span style={statAdd}>+{additions}</span> <span style={statDel}>−{deletions}</span>
        </span>
      </SectionLabel>
      {order === "smart" && smart ? (
        <SmartDiffGroups groups={groupFilesByRole(files, smart)} commenting={commenting} findings={visibleFindings} />
      ) : (
        <DiffViewer files={files} commenting={commenting} findings={visibleFindings} />
      )}
    </section>
  );
}
