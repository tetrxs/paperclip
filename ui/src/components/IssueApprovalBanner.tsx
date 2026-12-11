import { useQuery } from "@tanstack/react-query";
import type { Approval } from "@paperclipai/shared";
import { Hand } from "lucide-react";
import { Link } from "@/lib/router";
import { issuesApi } from "../api/issues";
import { queryKeys } from "../lib/queryKeys";
import { approvalPath, pendingApprovalLabel } from "../lib/pending-approval";
import { cn } from "../lib/utils";
import { approvalLabel } from "./ApprovalPayload";

const WAITING = new Set(["pending", "revision_requested"]);

function waitingApprovals(approvals: readonly Approval[] | undefined): Approval[] {
  return (approvals ?? [])
    .filter((approval) => WAITING.has(approval.status))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

/** Pinned above the chat while a linked approval waits for a person. */
export function IssueApprovalBannerView({
  approvals,
  className,
}: {
  approvals: readonly Approval[] | undefined;
  className?: string;
}) {
  const waiting = waitingApprovals(approvals);
  const first = waiting[0];
  if (!first) return null;
  return (
    <div
      role="status"
      data-issue-approval-banner=""
      className={cn(
        "flex items-center gap-2 rounded-lg bg-(--approval-waiting-bg) px-3 py-2 text-sm text-(--approval-waiting-fg)",
        className,
      )}
    >
      <Hand className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{pendingApprovalLabel(waiting.length)}</span>
        <span className="text-muted-foreground"> · {approvalLabel(first.type, first.payload as Record<string, unknown> | null)}</span>
      </span>
      <Link to={approvalPath(first.id)} className="shrink-0 font-medium underline-offset-2 hover:underline">
        Open approval
      </Link>
    </div>
  );
}

export function IssueApprovalBanner({ issueId, className }: { issueId: string; className?: string }) {
  // Shares the cache with the Activity tab's approval cards.
  const { data } = useQuery({
    queryKey: queryKeys.issues.approvals(issueId),
    queryFn: () => issuesApi.listApprovals(issueId),
  });
  return <IssueApprovalBannerView approvals={data} className={className} />;
}
