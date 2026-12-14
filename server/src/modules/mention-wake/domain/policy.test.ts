import { describe, expect, it } from "vitest";
import { countAgentExchanges, planWakes, type WakePolicyInput } from "./policy.js";

const A = "agent-a";
const B = "agent-b";
const D = "agent-d";

function input(overrides: Partial<WakePolicyInput> = {}): WakePolicyInput {
  return {
    mentioned: [A],
    authorAgentId: D,
    assigneeAgentId: null,
    agentStatus: {},
    busyAgentIds: new Set(),
    agentExchanges: 0,
    limits: { maxAgentExchanges: 6 },
    ...overrides,
  };
}

const summary = (decisions: ReturnType<typeof planWakes>) =>
  decisions.map((decision) => [decision.agentId, decision.wake, decision.reason]);

describe("planWakes", () => {
  it("never wakes the author and leaves the assignee to Paperclip", () => {
    expect(summary(planWakes(input({ mentioned: [A, B, D], authorAgentId: A, assigneeAgentId: B })))).toEqual([
      [A, false, "self"],
      [B, false, "assignee_woken_by_paperclip"],
      [D, true, "mentioned"],
    ]);
  });

  it("wakes agents mentioned by a person", () => {
    expect(planWakes(input({ authorAgentId: null }))[0]).toMatchObject({ wake: true, reason: "mentioned" });
  });

  it("defers a second mention while the agent still answers the first one, instead of dropping it", () => {
    expect(planWakes(input({ busyAgentIds: new Set([A]) }))[0]).toMatchObject({ wake: false, reason: "deferred" });
  });

  it("has no time-based cooldown: an agent that finished answering is woken again at once", () => {
    expect(planWakes(input({ busyAgentIds: new Set([B]) }))[0]).toMatchObject({ wake: true, reason: "mentioned" });
  });

  it("stops agents waking each other once they exchanged too often without progress", () => {
    expect(summary(planWakes(input({ mentioned: [A, B], agentExchanges: 6 })))).toEqual([
      [A, false, "loop_limit"],
      [B, false, "loop_limit"],
    ]);
    expect(planWakes(input({ agentExchanges: 5 }))[0].reason).toBe("mentioned");
  });

  it("never applies the loop limit to a person", () => {
    expect(planWakes(input({ authorAgentId: null, agentExchanges: 40 }))[0].reason).toBe("mentioned");
  });

  it("skips agents that cannot run", () => {
    const agentStatus = { [A]: "paused", [B]: "terminated", [D]: "pending_approval" };
    expect(planWakes(input({ mentioned: [A, B, D], authorAgentId: null, agentStatus })).map((decision) => decision.reason))
      .toEqual(["agent_paused", "agent_terminated", "agent_pending_approval"]);
  });
});

describe("countAgentExchanges", () => {
  const row = (commentId: string | null, reason = "mentioned", issueStatus = "in_progress", authorAgentId: string | null = D) =>
    ({ commentId, authorAgentId, issueStatus, reason });

  it("counts each agent comment once, even when it mentions several agents", () => {
    expect(countAgentExchanges([row("c2"), row("c2"), row("c1", "deferred")], "in_progress")).toEqual({ exchanges: 2, escalated: false });
  });

  it("stops counting at a status change", () => {
    expect(countAgentExchanges([row("c3"), row("c2", "mentioned", "todo"), row("c1")], "in_progress").exchanges).toBe(1);
  });

  it("ignores mentions by people and mentions that reached nobody", () => {
    expect(countAgentExchanges([row("c2", "mentioned", "in_progress", null), row("c1", "agent_paused")], "in_progress").exchanges).toBe(0);
  });

  it("remembers that the manager was already woken", () => {
    expect(countAgentExchanges([row(null, "loop_escalation", "in_progress", null), row("c1")], "in_progress").escalated).toBe(true);
  });
});
