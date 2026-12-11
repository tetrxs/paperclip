import type { IssueWaitingReason } from "@paperclipai/shared";
import { Clock, GitBranch, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { waitingReasonView, type WaitingTone } from "@/lib/waiting-reason";

const TONE_ICON: Record<WaitingTone, typeof Clock> = { person: UserRound, task: GitBranch, time: Clock };

/** Icon and one line saying why a task waits; a person's turn stands out. */
export function WaitingReasonLine({ reason, className }: { reason: IssueWaitingReason; className?: string }) {
  const view = waitingReasonView(reason);
  const Icon = TONE_ICON[view.tone];
  return (
    <p
      data-waiting-reason={reason.kind}
      title={view.text}
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-xs",
        view.tone === "person" ? "font-medium text-(--approval-waiting-fg)" : "text-muted-foreground",
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{view.text}</span>
    </p>
  );
}
