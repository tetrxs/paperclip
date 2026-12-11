import type { IssueWaitingReason, IssueWaitingReasonKind } from "@paperclipai/shared";
import { Link } from "@/lib/router";
import { useWaitingReasons } from "../hooks/useWaitingReasons";
import { waitingReasonView } from "../lib/waiting-reason";
import { cn } from "../lib/utils";
import { WaitingReasonLine } from "./WaitingReasonLine";

/** One line above the chat: why the task waits and where to act. */
export function IssueWaitingReasonNoticeView({
  reason,
  hiddenKinds = [],
  className,
}: {
  reason: IssueWaitingReason | undefined;
  /** Reasons another notice on the page already explains. */
  hiddenKinds?: readonly IssueWaitingReasonKind[];
  className?: string;
}) {
  if (!reason || hiddenKinds.includes(reason.kind)) return null;
  const view = waitingReasonView(reason);
  return (
    <div role="status" className={cn("flex items-center gap-2 rounded-lg border border-border px-3 py-2", className)}>
      <WaitingReasonLine reason={reason} className="min-w-0 flex-1 text-sm" />
      {view.href ? (
        <Link to={view.href} className="shrink-0 text-sm font-medium underline-offset-2 hover:underline">
          Open
        </Link>
      ) : null}
    </div>
  );
}

export function IssueWaitingReasonNotice({
  companyId,
  issueId,
  hiddenKinds,
  className,
}: {
  companyId: string;
  issueId: string;
  hiddenKinds?: readonly IssueWaitingReasonKind[];
  className?: string;
}) {
  // Same query family as the board, so live events refresh both.
  const reasons = useWaitingReasons({ companyId, issueIds: [issueId], enabled: true });
  return <IssueWaitingReasonNoticeView reason={reasons.get(issueId)} hiddenKinds={hiddenKinds} className={className} />;
}
