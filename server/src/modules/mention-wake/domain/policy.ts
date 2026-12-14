export interface WakeLimits {
  /**
   * Mentions from agents that may wake other agents on one issue since the
   * last status change or comment by a person. Stops agents from waking each
   * other without end, without dropping mentions on a timer.
   */
  maxAgentExchanges: number;
}

export const DEFAULT_LIMITS: WakeLimits = {
  maxAgentExchanges: 6,
};

export type WakeReason =
  | "mentioned"
  | "deferred"
  | "self"
  | "assignee_woken_by_paperclip"
  | "agent_paused"
  | "agent_terminated"
  | "agent_pending_approval"
  | "loop_limit";

export interface WakeDecision {
  agentId: string;
  /** True when the agent gets a run now. A deferred mention is delivered when its current mention run ends. */
  wake: boolean;
  reason: WakeReason;
}

export interface WakePolicyInput {
  mentioned: readonly string[];
  authorAgentId: string | null;
  assigneeAgentId: string | null;
  agentStatus: Readonly<Record<string, string | undefined>>;
  /** Agents that have a queued or running mention run on this issue. */
  busyAgentIds: ReadonlySet<string>;
  /** Mentions by agents on this issue since the last status change or comment by a person. */
  agentExchanges: number;
  limits: WakeLimits;
}

const NOT_INVOKABLE = new Set(["paused", "terminated", "pending_approval"]);

/**
 * Decides for every mentioned agent whether a mention wakes it now, later
 * (bundled after its current mention run on the issue), or not at all.
 *
 * The assignee is skipped because Paperclip already wakes the assignee on
 * every comment. Two agents that keep mentioning each other are stopped by
 * counting their exchanges without progress, not by a clock.
 */
export function planWakes(input: WakePolicyInput): WakeDecision[] {
  const loopStopped = input.authorAgentId !== null && input.agentExchanges >= input.limits.maxAgentExchanges;
  return input.mentioned.map((agentId): WakeDecision => {
    if (agentId === input.authorAgentId) return { agentId, wake: false, reason: "self" };
    if (agentId === input.assigneeAgentId) {
      return { agentId, wake: false, reason: "assignee_woken_by_paperclip" };
    }
    const status = input.agentStatus[agentId];
    if (status && NOT_INVOKABLE.has(status)) {
      return { agentId, wake: false, reason: `agent_${status}` as WakeReason };
    }
    if (loopStopped) return { agentId, wake: false, reason: "loop_limit" };
    if (input.busyAgentIds.has(agentId)) return { agentId, wake: false, reason: "deferred" };
    return { agentId, wake: true, reason: "mentioned" };
  });
}

export interface ExchangeRow {
  commentId: string | null;
  authorAgentId: string | null;
  /** The issue's status when the row was written. */
  issueStatus: string;
  reason: string;
}

/**
 * Counts mentions by agents since the last progress on the issue. `rows` are
 * the issue's delivery rows after the last comment by a person, newest first.
 * A different issue status in an older row marks a status change: counting
 * stops there. `escalated` tells whether the manager was already woken for
 * this stretch, so the loop notice is written once.
 */
export function countAgentExchanges(rows: readonly ExchangeRow[], currentStatus: string): { exchanges: number; escalated: boolean } {
  const comments = new Set<string>();
  let escalated = false;
  for (const row of rows) {
    if (row.issueStatus !== currentStatus) break;
    if (row.reason === "loop_escalation") escalated = true;
    if (row.authorAgentId && row.commentId && (row.reason === "mentioned" || row.reason === "deferred")) {
      comments.add(row.commentId);
    }
  }
  return { exchanges: comments.size, escalated };
}
