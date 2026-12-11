import type { IssueWaitingReason } from "@paperclipai/shared";
import { approvalPath } from "./pending-approval";

/** Who moves the task forward: a person, another task or agent, or the clock. */
export type WaitingTone = "person" | "task" | "time";

export interface WaitingReasonView {
  text: string;
  href: string | null;
  tone: WaitingTone;
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const issuePath = (identifier: string | null | undefined) => (identifier ? `/issues/${identifier}` : null);
const agentPath = (agentId: string | undefined) => (agentId ? `/agents/${agentId}` : null);

/** One short line that says why a task waits and where to fix it. */
export function waitingReasonView(reason: IssueWaitingReason): WaitingReasonView {
  switch (reason.kind) {
    case "approval":
      return {
        text: reason.approvalTitle ? `Waiting for approval: ${reason.approvalTitle}` : "Waiting for approval",
        href: reason.approvalId ? approvalPath(reason.approvalId) : null,
        tone: "person",
      };
    case "question":
      return { text: "Waiting for your answer", href: null, tone: "person" };
    case "blocker":
      return { text: `Blocked by ${reason.relatedIssueIdentifier ?? "another task"}`, href: issuePath(reason.relatedIssueIdentifier), tone: "task" };
    case "subtask": {
      const n = reason.openSubtasks ?? 1;
      return { text: `Waiting for ${n} subtask${n === 1 ? "" : "s"}`, href: issuePath(reason.relatedIssueIdentifier), tone: "task" };
    }
    case "agent_paused":
      return { text: `${reason.agentName ?? "The agent"} is paused`, href: agentPath(reason.agentId), tone: "person" };
    case "budget":
      return { text: `Budget used up: ${reason.agentName ?? "the agent"} is paused`, href: agentPath(reason.agentId), tone: "person" };
    case "retry":
      return { text: reason.until ? `Retrying at ${clock(reason.until)}` : "Retry scheduled", href: null, tone: "time" };
    case "run_failed":
      return { text: `${reason.agentName ? `${reason.agentName}'s` : "The"} last run failed`, href: null, tone: "person" };
    case "monitor":
      return { text: reason.until ? `Next check at ${clock(reason.until)}` : "Check scheduled", href: null, tone: "time" };
    case "blocked":
      return {
        text: reason.action ? `Blocked: ${reason.action}` : "Blocked, no reason given",
        href: null,
        tone: reason.owner === "board" ? "person" : "task",
      };
    case "review":
      return { text: "Waiting for review", href: null, tone: "person" };
    case "unassigned":
      return { text: "No one assigned", href: null, tone: "person" };
    case "queued":
      return { text: `Queued for ${reason.agentName ?? "the agent"}`, href: null, tone: "time" };
  }
}
