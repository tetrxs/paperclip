export interface WakeLimits {
  /** Minimum time between two mention wakes of the same agent on the same issue. */
  perAgentCooldownMs: number;
  /** Maximum mention wakes per issue within one hour, across all agents. */
  perIssuePerHour: number;
}

export const DEFAULT_LIMITS: WakeLimits = {
  perAgentCooldownMs: 10 * 60 * 1000,
  perIssuePerHour: 6,
};

export type WakeReason =
  | "mentioned"
  | "self"
  | "assignee_woken_by_paperclip"
  | "agent_paused"
  | "agent_terminated"
  | "agent_pending_approval"
  | "cooldown"
  | "issue_limit";

export interface WakeDecision {
  agentId: string;
  wake: boolean;
  reason: WakeReason;
}

export interface WakePolicyInput {
  mentioned: readonly string[];
  authorAgentId: string | null;
  assigneeAgentId: string | null;
  agentStatus: Readonly<Record<string, string | undefined>>;
  now: number;
  recent: {
    lastWakeByAgent: ReadonlyMap<string, number>;
    wakesLastHour: number;
  };
  limits: WakeLimits;
}

const NOT_INVOKABLE = new Set(["paused", "terminated", "pending_approval"]);

/**
 * Decides for every mentioned agent whether the plugin wakes it.
 *
 * The assignee is skipped because Paperclip already wakes the assignee on
 * every comment. The per-agent cooldown and the per-issue limit stop two
 * agents from waking each other without end.
 */
export function planWakes(input: WakePolicyInput): WakeDecision[] {
  const decisions: WakeDecision[] = input.mentioned.map((agentId) => {
    if (agentId === input.authorAgentId) return { agentId, wake: false, reason: "self" };
    if (agentId === input.assigneeAgentId) {
      return { agentId, wake: false, reason: "assignee_woken_by_paperclip" };
    }
    const status = input.agentStatus[agentId];
    if (status && NOT_INVOKABLE.has(status)) {
      return { agentId, wake: false, reason: `agent_${status}` as WakeReason };
    }
    const lastWake = input.recent.lastWakeByAgent.get(agentId);
    if (lastWake !== undefined && input.now - lastWake < input.limits.perAgentCooldownMs) {
      return { agentId, wake: false, reason: "cooldown" };
    }
    return { agentId, wake: true, reason: "mentioned" };
  });

  let remaining = Math.max(0, input.limits.perIssuePerHour - input.recent.wakesLastHour);
  for (const decision of decisions) {
    if (!decision.wake) continue;
    if (remaining > 0) {
      remaining -= 1;
    } else {
      decision.wake = false;
      decision.reason = "issue_limit";
    }
  }
  return decisions;
}
