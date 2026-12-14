import type { IssueUnblockDescriptor } from "@paperclipai/shared";

/**
 * Facts the issue route reads before an issue enters `blocked`, or before an
 * agent changes the unblock owner of a blocked issue.
 */
export type BlockedTransitionFacts = {
  actorType: "agent" | "user" | "board" | "system" | string;
  actorAgentId: string | null;
  assigneeAgentId: string | null;
  owner: IssueUnblockDescriptor["owner"] | null;
  /** An issue in `blockedByIssueIds` (requested or stored) is not done or cancelled. */
  hasUnresolvedBlocker: boolean;
  hasPendingApproval: boolean;
  pendingInteractions: Array<{ addresseeAgentId: string | null; addresseeUserId: string | null }>;
};

export type BlockedTransitionDecision =
  | { ok: true }
  | { ok: false; code: "blocked_owner_is_self" | "blocked_without_next_actor"; error: string };

const GUIDANCE =
  "Name who acts next: set blockedByIssueIds to the open task you wait for, " +
  "ask with a question card that has addresseeAgentId (or a person), " +
  "request a review stage, or set unblockDescriptor.owner to another agent ({\"agentId\": \"...\"}), " +
  "a person ({\"userId\": \"...\"}) or \"board\". " +
  "If you can continue yourself, keep the task in_progress and continue.";

function isAssignee(owner: BlockedTransitionFacts["owner"], facts: BlockedTransitionFacts): boolean {
  if (!owner || owner === "board" || !("agentId" in owner)) return false;
  return owner.agentId === facts.assigneeAgentId || owner.agentId === facts.actorAgentId;
}

/**
 * A blocked issue must name a next actor other than its assignee. People keep
 * the old rule (any blocker, card, approval or descriptor), because the person
 * who blocks is someone who can act. An agent must name someone else: an open
 * blocker task, a pending approval, a card addressed to another agent or a
 * person, or an unblock owner that is another agent, a person or the board.
 */
export function checkBlockedNextActor(facts: BlockedTransitionFacts): BlockedTransitionDecision {
  if (facts.actorType !== "agent") {
    const anything = facts.hasUnresolvedBlocker || facts.hasPendingApproval ||
      facts.pendingInteractions.length > 0 || facts.owner !== null;
    return anything
      ? { ok: true }
      : {
          ok: false,
          code: "blocked_without_next_actor",
          error: "Entering blocked requires unresolved blockers, a pending interaction/approval, or unblockDescriptor",
        };
  }
  if (facts.hasUnresolvedBlocker || facts.hasPendingApproval) return { ok: true };
  const addressedToOther = facts.pendingInteractions.some((card) =>
    card.addresseeUserId !== null ||
    (card.addresseeAgentId !== null && card.addresseeAgentId !== facts.assigneeAgentId));
  if (addressedToOther) return { ok: true };
  if (facts.owner && !isAssignee(facts.owner, facts)) return { ok: true };
  if (facts.owner) {
    return {
      ok: false,
      code: "blocked_owner_is_self",
      error: `A blocked task needs someone else to act next; you named the assignee as unblock owner. ${GUIDANCE}`,
    };
  }
  return {
    ok: false,
    code: "blocked_without_next_actor",
    error: `A blocked task needs someone else to act next, and this request names nobody. ${GUIDANCE}`,
  };
}
