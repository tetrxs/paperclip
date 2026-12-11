// Who may freeze (pause) another agent (G1 stage C).
//
// A leader may freeze anyone below it in its reporting line, never a peer, a
// superior or itself, and never across companies. A leader whose permissions
// set `canFreezeReports: false` may not. It may resume only an agent it froze
// itself or that one of its reports froze; everything else stays with people.
// Once a leader froze an agent, no other agent can lift that freeze; an agent
// never resumes itself, and a pause by a person stays with people.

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

function isAboveInChain(leaderId: string, agentId: string, agents: FreezeAuthorityAgent[]) {
  const byId = new Map(agents.map((agent) => [agent.id, agent]));
  const seen = new Set<string>([agentId]);
  let managerId = byId.get(agentId)?.reportsTo ?? null;
  while (managerId && !seen.has(managerId)) {
    if (managerId === leaderId) return true;
    seen.add(managerId);
    managerId = byId.get(managerId)?.reportsTo ?? null;
  }
  return false;
}

type LastPause = { actorType: string; actorId: string } | null;

function liftsLeaderFreeze(actorId: string, agents: FreezeAuthorityAgent[], lastPause: LastPause) {
  if (lastPause?.actorType !== "agent") return false;
  return actorId === lastPause.actorId || isAboveInChain(actorId, lastPause.actorId, agents);
}

export function canAgentResumeFrozenAgent(input: {
  actor: FreezeAuthorityAgent;
  target: FreezeAuthorityAgent;
  agents: FreezeAuthorityAgent[];
  lastPause: LastPause;
}): FreezeAuthorityDecision {
  const freeze = canAgentFreezeAgent(input);
  if (!freeze.allowed) return freeze;
  if (!liftsLeaderFreeze(input.actor.id, input.agents, input.lastPause)) {
    return { allowed: false, reason: "A leader can only resume an agent that it or a leader below it froze" };
  }
  return { allowed: true, reason: "This leader or one of its reports froze the agent" };
}

// Who may not resume a paused agent, whatever general agent-config grants it
// holds: the agent itself never; a pause by a person stays with people; a
// freeze by a leader stays with that leader, the leaders above it, or people.
export function leaderFreezeHold(input: {
  actor: FreezeAuthorityAgent;
  agents: FreezeAuthorityAgent[];
  lastPause: LastPause;
  targetId?: string;
}): { held: boolean; reason: string } {
  if (input.targetId && input.actor.id === input.targetId) {
    return { held: true, reason: "An agent cannot resume itself" };
  }
  if (input.lastPause?.actorType === "user") {
    return { held: true, reason: "A person paused this agent; only a person can resume it" };
  }
  if (input.lastPause?.actorType !== "agent") return { held: false, reason: "No person or leader paused this agent" };
  if (liftsLeaderFreeze(input.actor.id, input.agents, input.lastPause)) {
    return { held: false, reason: "This agent froze it or leads the agent that did" };
  }
  return { held: true, reason: "A leader froze this agent; only that leader, its leaders or the board can resume it" };
}
