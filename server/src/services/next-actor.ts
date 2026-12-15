/**
 * Who acts next on an open task. Every open task needs exactly one next actor
 * that Paperclip knows and can reach: a running or queued execution, a person
 * who owns the task, a blocker, open subtasks (their end wakes the lead), an approval, a monitor, a running background job, a pending review stage,
 * or a card that waits on someone other than the assignee. When none of these
 * exists, the result names the concrete gap so a repair can address it.
 *
 * Pure: the caller collects the facts.
 */
export type NextActorFacts = {
  status: string;
  assigneeAgentId: string | null;
  assigneeUserId: string | null;
  /** The assignee agent can be woken now (not paused, terminated or waiting for approval). */
  assigneeReachable: boolean;
  /** A queued, running or held run or wake exists for the task. */
  hasActiveExecution: boolean;
  hasUnresolvedBlocker: boolean;
  /** A subtask is open and not parked in the backlog; Paperclip wakes the assignee when the last one ends. */
  hasOpenChildren?: boolean;
  hasPendingApproval: boolean;
  monitorActive: boolean;
  /** A background job of the task is queued or running; its end wakes the assignee. */
  hasOpenBackgroundJob?: boolean;
  executionStagePending: boolean;
  pendingInteractions: Array<{ addresseeAgentId: string | null; addresseeUserId: string | null }>;
};

export type NextActorVia =
  | "closed"
  | "user_owner"
  | "active_execution"
  | "blocker"
  | "children"
  | "approval"
  | "monitor"
  | "background_job"
  | "execution_stage"
  | "interaction";

export type MissingNextActorReason =
  | "card_waits_on_assignee"
  | "human_not_reached"
  | "no_owner"
  | "owner_unreachable"
  | "run_ended_without_next_step";

export type NextActorResult =
  | { ok: true; via: NextActorVia }
  | { ok: false; reason: MissingNextActorReason };

const CLOSED_STATUSES = new Set(["done", "cancelled"]);

/** A card waits on someone other than the assignee. A card without addressee goes to the board. */
export function interactionWaitsOnOther(
  interaction: { addresseeAgentId: string | null; addresseeUserId: string | null },
  assigneeAgentId: string | null,
) {
  if (interaction.addresseeUserId) return true;
  if (!interaction.addresseeAgentId) return true;
  return interaction.addresseeAgentId !== assigneeAgentId;
}

export function resolveNextActor(facts: NextActorFacts): NextActorResult {
  if (CLOSED_STATUSES.has(facts.status)) return { ok: true, via: "closed" };
  if (facts.assigneeUserId) return { ok: true, via: "user_owner" };
  if (facts.hasActiveExecution) return { ok: true, via: "active_execution" };
  if (facts.hasUnresolvedBlocker) return { ok: true, via: "blocker" };
  if (facts.hasOpenChildren) return { ok: true, via: "children" };
  if (facts.hasPendingApproval) return { ok: true, via: "approval" };
  if (facts.monitorActive) return { ok: true, via: "monitor" };
  if (facts.hasOpenBackgroundJob) return { ok: true, via: "background_job" };
  if (facts.executionStagePending) return { ok: true, via: "execution_stage" };
  if (facts.pendingInteractions.some((row) => interactionWaitsOnOther(row, facts.assigneeAgentId))) {
    return { ok: true, via: "interaction" };
  }
  if (!facts.assigneeAgentId) return { ok: false, reason: "no_owner" };
  if (!facts.assigneeReachable) return { ok: false, reason: "owner_unreachable" };
  if (facts.pendingInteractions.length > 0) return { ok: false, reason: "card_waits_on_assignee" };
  return { ok: false, reason: "run_ended_without_next_step" };
}

const MISSING_REASON_TEXT: Record<MissingNextActorReason, string> = {
  card_waits_on_assignee:
    "The only open card on this task waits on its own assignee, so nobody else will answer it.",
  human_not_reached:
    "A person must act on this task, but the message to them could not be delivered, so they do not know.",
  no_owner: "The task is open but has no owner.",
  owner_unreachable: "The task's owner cannot be woken right now.",
  run_ended_without_next_step:
    "The last run ended while the task was still open, and nobody is set to act next: no queued run, blocker, card, approval, monitor or background job.",
};

export function describeMissingNextActor(reason: MissingNextActorReason) {
  return MISSING_REASON_TEXT[reason];
}
