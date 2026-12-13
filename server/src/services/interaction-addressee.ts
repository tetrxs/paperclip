/**
 * Facts the interaction service reads before it stores a card an agent creates.
 */
export type InteractionAddresseeFacts = {
  kind: string;
  creatorIsAgent: boolean;
  /** The creating agent; never chosen as addressee. */
  creatorAgentId?: string | null;
  /** Tool actions, secret proposals and quality reviews may be answered only by a person. */
  humanOnly?: boolean;
  assigneeAgentId: string | null;
  addresseeAgentId: string | null;
  addresseeUserId: string | null;
  /** The participant of the current review stage, else of the first review stage of the policy. */
  reviewer: { agentId?: string | null; userId?: string | null } | null;
  assigneeReportsTo: string | null;
  /** The person responsible for the run that creates the card. */
  responsibleUserId: string | null;
};

export type InteractionAddressee =
  | { kind: "agent"; agentId: string; source: "given" | "reviewer" | "manager" }
  | { kind: "user"; userId: string; source: "given" | "reviewer" | "responsible_user" }
  | { kind: "none" }
  | { kind: "unchanged" };

/**
 * A card an agent creates must reach someone other than the assignee, or no
 * one answers it and the task waits. Without a usable addressee the card goes
 * to the reviewer of the review stage, else to the assignee's manager, else to
 * the responsible person. A question to the user (`ask_user_questions`) goes
 * to the responsible person first. Cards by people stay as they are.
 */
export function resolveInteractionAddressee(facts: InteractionAddresseeFacts): InteractionAddressee {
  if (!facts.creatorIsAgent) return { kind: "unchanged" };
  if (facts.addresseeUserId) return { kind: "user", userId: facts.addresseeUserId, source: "given" };
  const notAssignee = (agentId: string | null | undefined): agentId is string =>
    Boolean(agentId) && agentId !== facts.assigneeAgentId && agentId !== facts.creatorAgentId;
  if (facts.humanOnly) {
    return facts.responsibleUserId
      ? { kind: "user", userId: facts.responsibleUserId, source: "responsible_user" }
      : facts.reviewer?.userId
        ? { kind: "user", userId: facts.reviewer.userId, source: "reviewer" }
        : { kind: "none" };
  }
  if (notAssignee(facts.addresseeAgentId)) return { kind: "agent", agentId: facts.addresseeAgentId, source: "given" };

  const candidates: InteractionAddressee[] = [];
  const person = facts.responsibleUserId
    ? ({ kind: "user", userId: facts.responsibleUserId, source: "responsible_user" } as const)
    : null;
  if (facts.kind === "ask_user_questions" && person) candidates.push(person);
  if (notAssignee(facts.reviewer?.agentId)) candidates.push({ kind: "agent", agentId: facts.reviewer.agentId, source: "reviewer" });
  else if (facts.reviewer?.userId) candidates.push({ kind: "user", userId: facts.reviewer.userId, source: "reviewer" });
  if (notAssignee(facts.assigneeReportsTo)) candidates.push({ kind: "agent", agentId: facts.assigneeReportsTo, source: "manager" });
  if (person) candidates.push(person);
  return candidates[0] ?? { kind: "none" };
}
