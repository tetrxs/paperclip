import { describe, expect, it } from "vitest";
import { describeMissingNextActor, resolveNextActor, type NextActorFacts } from "./next-actor.js";

const ASSIGNEE = "agent-assignee";
const OTHER = "agent-other";

function facts(overrides: Partial<NextActorFacts> = {}): NextActorFacts {
  return {
    status: "in_progress",
    assigneeAgentId: ASSIGNEE,
    assigneeUserId: null,
    assigneeReachable: true,
    hasActiveExecution: false,
    hasUnresolvedBlocker: false,
    hasPendingApproval: false,
    monitorActive: false,
    executionStagePending: false,
    pendingInteractions: [],
    ...overrides,
  };
}

describe("resolveNextActor", () => {
  it("counts open subtasks as the next actor: their end wakes the lead", () => {
    expect(resolveNextActor(facts({ hasOpenChildren: true }))).toEqual({ ok: true, via: "children" });
  });

  it("counts a running background job as the next actor", () => {
    expect(resolveNextActor(facts({ hasOpenBackgroundJob: true }))).toEqual({ ok: true, via: "background_job" });
  });

  it("needs no next actor on a closed task", () => {
    expect(resolveNextActor(facts({ status: "done" }))).toEqual({ ok: true, via: "closed" });
    expect(resolveNextActor(facts({ status: "cancelled" }))).toEqual({ ok: true, via: "closed" });
  });

  it("names the person who owns the task", () => {
    expect(resolveNextActor(facts({ assigneeAgentId: null, assigneeUserId: "user-1" })))
      .toEqual({ ok: true, via: "user_owner" });
  });

  it("accepts a queued or running execution", () => {
    expect(resolveNextActor(facts({ hasActiveExecution: true }))).toEqual({ ok: true, via: "active_execution" });
  });

  it("accepts a blocker, an approval, a monitor and a pending review stage", () => {
    expect(resolveNextActor(facts({ hasUnresolvedBlocker: true })).ok).toBe(true);
    expect(resolveNextActor(facts({ hasPendingApproval: true })).ok).toBe(true);
    expect(resolveNextActor(facts({ monitorActive: true })).ok).toBe(true);
    expect(resolveNextActor(facts({ executionStagePending: true })).ok).toBe(true);
  });

  it("accepts a card that waits on someone other than the assignee", () => {
    expect(resolveNextActor(facts({ pendingInteractions: [{ addresseeAgentId: OTHER, addresseeUserId: null }] })))
      .toEqual({ ok: true, via: "interaction" });
    expect(resolveNextActor(facts({ pendingInteractions: [{ addresseeAgentId: null, addresseeUserId: "user-1" }] })))
      .toEqual({ ok: true, via: "interaction" });
  });

  it("accepts a card without addressee, because the board answers it", () => {
    expect(resolveNextActor(facts({ pendingInteractions: [{ addresseeAgentId: null, addresseeUserId: null }] })))
      .toEqual({ ok: true, via: "interaction" });
  });

  it("reports a card that waits on the assignee itself", () => {
    expect(resolveNextActor(facts({ pendingInteractions: [{ addresseeAgentId: ASSIGNEE, addresseeUserId: null }] })))
      .toEqual({ ok: false, reason: "card_waits_on_assignee" });
  });

  it("reports an open task without an owner", () => {
    expect(resolveNextActor(facts({ assigneeAgentId: null })))
      .toEqual({ ok: false, reason: "no_owner" });
  });

  it("reports an owner that Paperclip cannot wake", () => {
    expect(resolveNextActor(facts({ assigneeReachable: false })))
      .toEqual({ ok: false, reason: "owner_unreachable" });
  });

  it("reports a run that ended without a next step", () => {
    expect(resolveNextActor(facts())).toEqual({ ok: false, reason: "run_ended_without_next_step" });
  });

  it("explains each missing reason in one sentence", () => {
    for (const reason of ["card_waits_on_assignee", "no_owner", "owner_unreachable", "run_ended_without_next_step"] as const) {
      expect(describeMissingNextActor(reason)).toMatch(/\.$/);
    }
  });
});
