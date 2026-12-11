// Who may freeze (pause) another agent (G1 stage C).
//
// A leader may freeze anyone below it in its reporting line, never a peer, a
// superior or itself, and never across companies. A leader whose permissions
// set `canFreezeReports: false` may not. It may resume only an agent it froze
// itself; everything else stays with people.

export type FreezeAuthorityAgent = {
  id: string;
  companyId: string;
  reportsTo: string | null;
  status: string;
  permissions: unknown;
};

export type FreezeAuthorityDecision = { allowed: boolean; reason: string };

function freezeSwitchedOff(permissions: unknown) {
  return Boolean(permissions && typeof permissions === "object"
    && (permissions as Record<string, unknown>).canFreezeReports === false);
}

export function canAgentFreezeAgent(input: {
  actor: FreezeAuthorityAgent;
  target: FreezeAuthorityAgent;
  agents: FreezeAuthorityAgent[];
}): FreezeAuthorityDecision {
  const { actor, target, agents } = input;
  if (actor.companyId !== target.companyId) return { allowed: false, reason: "The agent belongs to another company" };
  if (actor.id === target.id) return { allowed: false, reason: "An agent cannot freeze itself" };
  if (actor.status === "terminated") return { allowed: false, reason: "A terminated agent cannot freeze anyone" };
  if (freezeSwitchedOff(actor.permissions)) {
    return { allowed: false, reason: "Freezing reports is switched off for this agent" };
  }
  const byId = new Map(agents.filter((agent) => agent.companyId === actor.companyId).map((agent) => [agent.id, agent]));
  const seen = new Set<string>([target.id]);
  let managerId = target.reportsTo;
  while (managerId && !seen.has(managerId)) {
    if (managerId === actor.id) return { allowed: true, reason: "The agent reports to this leader" };
    seen.add(managerId);
    managerId = byId.get(managerId)?.reportsTo ?? null;
  }
  return { allowed: false, reason: "Only a leader can freeze agents that report to it" };
}

export function canAgentResumeFrozenAgent(input: {
  actor: FreezeAuthorityAgent;
  target: FreezeAuthorityAgent;
  agents: FreezeAuthorityAgent[];
  lastPause: { actorType: string; actorId: string } | null;
}): FreezeAuthorityDecision {
  const freeze = canAgentFreezeAgent(input);
  if (!freeze.allowed) return freeze;
  if (input.lastPause?.actorType !== "agent" || input.lastPause.actorId !== input.actor.id) {
    return { allowed: false, reason: "A leader can only resume an agent it froze itself" };
  }
  return { allowed: true, reason: "This leader froze the agent" };
}
