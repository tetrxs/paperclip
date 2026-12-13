import { describe, expect, it } from "vitest";
import { checkBlockedNextActor, type BlockedTransitionFacts } from "./blocked-transition.js";

const self = "a0000000-0000-4000-8000-000000000001";
const peer = "a0000000-0000-4000-8000-000000000002";

function facts(patch: Partial<BlockedTransitionFacts> = {}): BlockedTransitionFacts {
  return {
    actorType: "agent",
    actorAgentId: self,
    assigneeAgentId: self,
    owner: null,
    hasUnresolvedBlocker: false,
    hasPendingApproval: false,
    pendingInteractions: [],
    ...patch,
  };
}

describe("checkBlockedNextActor", () => {
  it("accepts an agent that names another agent as unblock owner", () => {
    expect(checkBlockedNextActor(facts({ owner: { agentId: peer } }))).toEqual({ ok: true });
  });

  it.each([
    ["the board", "board" as const],
    ["a person", { userId: "user-1" }],
  ])("accepts an agent that names %s as unblock owner", (_label, owner) => {
    expect(checkBlockedNextActor(facts({ owner }))).toEqual({ ok: true });
  });

  it("rejects an agent that names itself as unblock owner, with guidance", () => {
    const result = checkBlockedNextActor(facts({ owner: { agentId: self } }));
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("blocked_owner_is_self");
    expect(result.error).toContain("someone else");
    expect(result.error).toContain("blockedByIssueIds");
    expect(result.error).toContain("addresseeAgentId");
    expect(result.error).toContain('"board"');
  });

  it("rejects an agent that names the assignee as owner when it is not the assignee itself", () => {
    const result = checkBlockedNextActor(facts({ actorAgentId: peer, owner: { agentId: self } }));
    expect(result).toMatchObject({ ok: false, code: "blocked_owner_is_self" });
  });

  it("rejects an agent that blocks with nothing that names someone else", () => {
    expect(checkBlockedNextActor(facts())).toMatchObject({ ok: false, code: "blocked_without_next_actor" });
  });

  it("accepts an open blocker task even with itself as owner", () => {
    expect(checkBlockedNextActor(facts({ owner: { agentId: self }, hasUnresolvedBlocker: true }))).toEqual({ ok: true });
  });

  it("accepts a pending approval", () => {
    expect(checkBlockedNextActor(facts({ hasPendingApproval: true }))).toEqual({ ok: true });
  });

  it("accepts a pending card addressed to another agent or a person", () => {
    expect(checkBlockedNextActor(facts({ pendingInteractions: [{ addresseeAgentId: peer, addresseeUserId: null }] }))).toEqual({ ok: true });
    expect(checkBlockedNextActor(facts({ pendingInteractions: [{ addresseeAgentId: null, addresseeUserId: "user-1" }] }))).toEqual({ ok: true });
  });

  it("does not count a card addressed to the assignee or to nobody", () => {
    expect(checkBlockedNextActor(facts({ pendingInteractions: [{ addresseeAgentId: self, addresseeUserId: null }] })).ok).toBe(false);
    expect(checkBlockedNextActor(facts({ pendingInteractions: [{ addresseeAgentId: null, addresseeUserId: null }] })).ok).toBe(false);
  });

  it("keeps the rule for people: any blocker, card, approval or descriptor is enough", () => {
    expect(checkBlockedNextActor(facts({ actorType: "user", actorAgentId: null, owner: { agentId: self } }))).toEqual({ ok: true });
    expect(checkBlockedNextActor(facts({ actorType: "user", actorAgentId: null, pendingInteractions: [{ addresseeAgentId: null, addresseeUserId: null }] }))).toEqual({ ok: true });
    expect(checkBlockedNextActor(facts({ actorType: "user", actorAgentId: null }))).toMatchObject({ ok: false, code: "blocked_without_next_actor" });
  });
});
