import { describe, expect, it } from "vitest";
import { resolveWaitingReason, type WaitingFacts } from "./waiting-reason.js";

const now = new Date("2026-12-11T12:00:00Z");
const base = (over: Partial<WaitingFacts["issue"]> = {}, rest: Partial<Omit<WaitingFacts, "issue">> = {}): WaitingFacts => ({
  issue: {
    id: "i1", status: "in_progress", assigneeAgentId: "a1", assigneeUserId: null,
    unblockDescriptor: null, monitorNextCheckAt: null, blockedTransitionAt: null,
    updatedAt: new Date("2026-12-11T11:00:00Z"), ...over,
  },
  approvals: [], interactions: [], blockers: [], subtasks: [], runs: [],
  agent: { id: "a1", name: "Mia", status: "idle", pauseReason: null, pausedAt: null },
  now,
  ...rest,
});

describe("resolveWaitingReason", () => {
  it("says nothing for finished, parked or running tasks", () => {
    expect(resolveWaitingReason(base({ status: "done" }))).toBeNull();
    expect(resolveWaitingReason(base({ status: "cancelled" }))).toBeNull();
    expect(resolveWaitingReason(base({ status: "backlog", assigneeAgentId: null }, { agent: null }))).toBeNull();
    expect(resolveWaitingReason(base({}, {
      runs: [{ status: "running", scheduledRetryAt: null, createdAt: now }],
      approvals: [{ id: "ap1", title: "Post?", createdAt: now }],
    }))).toBeNull();
    // Assigned to an agent that is free: the agent picks it up, nothing to explain.
    expect(resolveWaitingReason(base({ status: "todo" }))).toBeNull();
  });

  it("names a pending approval first, with its title", () => {
    expect(resolveWaitingReason(base({ status: "in_review" }, {
      approvals: [{ id: "ap1", title: "Newsletter verschicken?", createdAt: new Date("2026-12-11T11:30:00Z") }],
      interactions: [{ id: "q1", createdAt: now }],
    }))).toEqual({
      issueId: "i1", kind: "approval", since: "2026-12-11T11:30:00.000Z", until: null,
      approvalId: "ap1", approvalTitle: "Newsletter verschicken?", owner: "board",
    });
  });

  it("names a question to a person", () => {
    expect(resolveWaitingReason(base({}, { interactions: [{ id: "q1", createdAt: now }] })))
      .toMatchObject({ kind: "question", interactionId: "q1", owner: "board" });
  });

  it("names the blocking task, then open subtasks", () => {
    expect(resolveWaitingReason(base({ status: "blocked" }, {
      blockers: [{ id: "b1", identifier: "LAB-1", status: "todo" }],
      subtasks: [{ id: "s1", identifier: "LAB-2", createdAt: now }],
    }))).toMatchObject({ kind: "blocker", relatedIssueId: "b1", relatedIssueIdentifier: "LAB-1" });
    expect(resolveWaitingReason(base({}, {
      subtasks: [{ id: "s1", identifier: "LAB-2", createdAt: now }, { id: "s2", identifier: "LAB-3", createdAt: now }],
    }))).toMatchObject({ kind: "subtask", openSubtasks: 2, relatedIssueId: "s1", relatedIssueIdentifier: "LAB-2" });
  });

  it("tells a paused agent from a spent budget", () => {
    const pausedAt = new Date("2026-12-11T10:00:00Z");
    expect(resolveWaitingReason(base({ status: "todo" }, {
      agent: { id: "a1", name: "Paul", status: "paused", pauseReason: "manual", pausedAt },
    }))).toMatchObject({ kind: "agent_paused", agentId: "a1", agentName: "Paul", since: pausedAt.toISOString(), owner: "board" });
    expect(resolveWaitingReason(base({ status: "todo" }, {
      agent: { id: "a1", name: "Paul", status: "paused", pauseReason: "budget", pausedAt },
    }))).toMatchObject({ kind: "budget", agentName: "Paul" });
  });

  it("gives the time a retry or a scheduled check ends the wait", () => {
    const at = new Date("2026-12-11T12:05:00Z");
    expect(resolveWaitingReason(base({}, { runs: [{ status: "scheduled_retry", scheduledRetryAt: at, createdAt: now }] })))
      .toMatchObject({ kind: "retry", until: at.toISOString(), owner: null });
    expect(resolveWaitingReason(base({ monitorNextCheckAt: at })))
      .toMatchObject({ kind: "monitor", until: at.toISOString() });
    // A check in the past is due, not a reason to wait.
    expect(resolveWaitingReason(base({ status: "todo", monitorNextCheckAt: new Date("2026-12-11T11:00:00Z") }))).toBeNull();
  });

  it("names a task whose last run failed and that no retry will pick up", () => {
    const failedAt = new Date("2026-12-11T11:50:00Z");
    expect(resolveWaitingReason(base({}, { lastRun: { status: "failed", finishedAt: failedAt } })))
      .toMatchObject({ kind: "run_failed", since: failedAt.toISOString(), agentName: "Mia", owner: "board" });
    expect(resolveWaitingReason(base({}, {
      lastRun: { status: "failed", finishedAt: failedAt },
      runs: [{ status: "scheduled_retry", scheduledRetryAt: now, createdAt: now }],
    }))?.kind).toBe("retry");
    expect(resolveWaitingReason(base({ status: "todo" }, { lastRun: { status: "succeeded", finishedAt: failedAt } }))).toBeNull();
  });

  it("uses what the blocked task says must happen, and who must do it", () => {
    const since = new Date("2026-12-11T11:45:00Z");
    expect(resolveWaitingReason(base({
      status: "blocked", blockedTransitionAt: since,
      unblockDescriptor: { owner: { agentId: "a1" }, action: "Zugang freigeben" },
    }))).toMatchObject({ kind: "blocked", action: "Zugang freigeben", owner: "agent", since: since.toISOString() });
    expect(resolveWaitingReason(base({ status: "blocked", unblockDescriptor: { owner: "board", action: "Entscheiden" } })))
      .toMatchObject({ kind: "blocked", owner: "board" });
    expect(resolveWaitingReason(base({ status: "blocked" }))).toMatchObject({ kind: "blocked", action: null, owner: null });
  });

  it("names a review, a missing assignee and a queued run", () => {
    expect(resolveWaitingReason(base({ status: "in_review" }))).toMatchObject({ kind: "review" });
    expect(resolveWaitingReason(base({ status: "todo", assigneeAgentId: null }, { agent: null })))
      .toMatchObject({ kind: "unassigned", owner: "board" });
    expect(resolveWaitingReason(base({ status: "todo" }, { runs: [{ status: "queued", scheduledRetryAt: null, createdAt: now }] })))
      .toMatchObject({ kind: "queued", agentName: "Mia", since: now.toISOString() });
  });
});
