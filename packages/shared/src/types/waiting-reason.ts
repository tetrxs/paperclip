/**
 * Why a task that nobody works on right now is waiting, and what would move it.
 * Exactly one reason per task, the most actionable first. Labels are built in
 * the UI; the server only states the facts.
 */
export type IssueWaitingReasonKind =
  | "approval"
  | "question"
  | "blocker"
  | "subtask"
  | "agent_paused"
  | "budget"
  | "retry"
  | "run_failed"
  | "monitor"
  | "blocked"
  | "review"
  | "unassigned"
  | "queued";

export interface IssueWaitingReason {
  issueId: string;
  kind: IssueWaitingReasonKind;
  /** When the wait started, if known (ISO). */
  since: string | null;
  /** When the wait ends by itself (retry or scheduled check), if it does (ISO). */
  until: string | null;
  approvalId?: string;
  approvalTitle?: string | null;
  interactionId?: string;
  /** The task this one waits for: the blocking task or the first open subtask. */
  relatedIssueId?: string;
  relatedIssueIdentifier?: string | null;
  openSubtasks?: number;
  agentId?: string;
  agentName?: string;
  /** What must happen, as the agent or Paperclip wrote it (blocked tasks). */
  action?: string | null;
  /** Who must act: "board" (a person), "agent" or null when unknown. */
  owner?: "board" | "agent" | null;
}
