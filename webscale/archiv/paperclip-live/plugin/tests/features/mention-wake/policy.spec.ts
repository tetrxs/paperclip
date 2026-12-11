import { describe, expect, it } from "vitest";
import { planWakes, type WakePolicyInput } from "../../../src/features/mention-wake/policy.js";

const A = "agent-a";
const B = "agent-b";
const D = "agent-d";

function input(overrides: Partial<WakePolicyInput> = {}): WakePolicyInput {
  return {
    mentioned: [A],
    authorAgentId: D,
    assigneeAgentId: null,
    agentStatus: {},
    now: 1_000_000,
    recent: { lastWakeByAgent: new Map(), wakesLastHour: 0 },
    limits: { perAgentCooldownMs: 600_000, perIssuePerHour: 6 },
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

  it("applies the per-agent cooldown", () => {
    const recent = { lastWakeByAgent: new Map([[A, 1_000_000 - 60_000]]), wakesLastHour: 1 };
    expect(planWakes(input({ recent }))[0].reason).toBe("cooldown");
    const later = { lastWakeByAgent: new Map([[A, 1_000_000 - 700_000]]), wakesLastHour: 1 };
    expect(planWakes(input({ recent: later }))[0].wake).toBe(true);
  });

  it("stops at the per-issue limit", () => {
    const recent = { lastWakeByAgent: new Map(), wakesLastHour: 5 };
    expect(planWakes(input({ mentioned: [A, B], recent })).map((decision) => decision.reason))
      .toEqual(["mentioned", "issue_limit"]);
  });

  it("skips agents that cannot run", () => {
    const agentStatus = { [A]: "paused", [B]: "terminated", [D]: "pending_approval" };
    expect(planWakes(input({ mentioned: [A, B, D], authorAgentId: null, agentStatus })).map((decision) => decision.reason))
      .toEqual(["agent_paused", "agent_terminated", "agent_pending_approval"]);
  });
});
