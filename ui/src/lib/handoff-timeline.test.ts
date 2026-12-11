import { describe, expect, it } from "vitest";
import type { ActivityEvent } from "@paperclipai/shared";
import { buildHandoffTimeline, type HandoffRun } from "./handoff-timeline";

const MIA = "agent-mia";
const PAUL = "agent-paul";
const T0 = Date.parse("2026-12-11T10:00:00.000Z");
const at = (seconds: number) => new Date(T0 + seconds * 1000);
const iso = (seconds: number) => at(seconds).toISOString();

let seq = 0;
function event(action: string, seconds: number, details: Record<string, unknown>, actorType: ActivityEvent["actorType"] = "agent"): ActivityEvent {
  seq += 1;
  return {
    id: `e${seq}`,
    companyId: "c1",
    actorType,
    actorId: "x",
    action,
    entityType: "issue",
    entityId: "i1",
    agentId: null,
    runId: null,
    details,
    createdAt: at(seconds),
  };
}

const run = (agentId: string, start: number, end: number | null, status = "succeeded"): HandoffRun => ({
  runId: `r-${agentId}-${start}`,
  agentId,
  status,
  startedAt: iso(start),
  finishedAt: end === null ? null : iso(end),
});

// Mia works, hands over to Paul (todo), Paul checks out, works and finishes.
const handoffActivity = [
  event("issue.created", 0, { status: "todo", assigneeAgentId: MIA, assigneeUserId: null }, "user"),
  event("issue.checked_out", 2, { status: "in_progress", agentId: MIA }),
  event("issue.updated", 10, { status: "todo", assigneeAgentId: PAUL, _previous: { status: "in_progress", assigneeAgentId: MIA } }),
  event("issue.checked_out", 15, { status: "in_progress", agentId: PAUL }),
  event("issue.updated", 20, { status: "done", _previous: { status: "in_progress" } }),
];

describe("buildHandoffTimeline", () => {
  it("splits a handoff into who held the task, when it was worked on and when it waited", () => {
    const timeline = buildHandoffTimeline({
      activity: handoffActivity,
      runs: [run(MIA, 1, 10), run(PAUL, 14, 20)],
      current: { status: "done", assigneeAgentId: PAUL, assigneeUserId: null },
      now: at(100),
    });
    expect(timeline.start).toBe(iso(0));
    expect(timeline.end).toBe(iso(20));
    expect(timeline.segments.map((s) => [s.kind, s.agentId, s.from, s.to])).toEqual([
      ["queued", MIA, iso(0), iso(1)],
      ["working", MIA, iso(1), iso(10)],
      ["queued", PAUL, iso(10), iso(14)],
      ["working", PAUL, iso(14), iso(20)],
    ]);
    expect(timeline.summary).toMatchObject({
      totalMs: 20_000,
      handoffs: 1,
      workingMsByAgent: { [MIA]: 9_000, [PAUL]: 6_000 },
      waitingMs: 5_000,
    });
    expect(timeline.runs).toHaveLength(2);
  });

  it("marks review and blocked time as waiting with a reason, and ends an open task now", () => {
    const timeline = buildHandoffTimeline({
      activity: [
        event("issue.created", 0, { status: "todo", assigneeAgentId: MIA }, "user"),
        event("issue.checked_out", 1, { status: "in_progress", agentId: MIA }),
        event("issue.updated", 5, { status: "in_review", _previous: { status: "in_progress" } }),
        event("issue.updated", 30, { status: "in_progress", _previous: { status: "in_review" } }),
        event("issue.updated", 40, { status: "blocked", _previous: { status: "in_progress" } }),
      ],
      runs: [run(MIA, 1, 5), run(MIA, 30, 40)],
      current: { status: "blocked", assigneeAgentId: MIA, assigneeUserId: null },
      now: at(60),
      currentReason: "Blocked: Zugang freigeben",
    });
    expect(timeline.end).toBe(iso(60));
    expect(timeline.open).toBe(true);
    expect(timeline.segments.map((s) => [s.kind, s.reason, s.from, s.to])).toEqual([
      ["queued", null, iso(0), iso(1)],
      ["working", null, iso(1), iso(5)],
      ["waiting", "In review", iso(5), iso(30)],
      ["working", null, iso(30), iso(40)],
      ["waiting", "Blocked: Zugang freigeben", iso(40), iso(60)],
    ]);
    expect(timeline.summary.longestWait).toEqual({ reason: "In review", ms: 25_000 });
    expect(timeline.summary.waitingMs).toBe(46_000);
  });

  it("treats a task with a person or with no one as waiting on them", () => {
    const timeline = buildHandoffTimeline({
      activity: [
        event("issue.created", 0, { status: "todo", assigneeAgentId: null, assigneeUserId: null }, "user"),
        event("issue.updated", 10, { assigneeUserId: "user-1", _previous: { assigneeUserId: null } }, "user"),
        event("issue.updated", 20, { status: "done", _previous: { status: "todo" } }, "user"),
      ],
      runs: [],
      current: { status: "done", assigneeAgentId: null, assigneeUserId: "user-1" },
      now: at(99),
    });
    expect(timeline.segments.map((s) => [s.kind, s.reason, s.userId])).toEqual([
      ["waiting", "No one assigned", null],
      ["waiting", "With a person", "user-1"],
    ]);
    expect(timeline.summary.handoffs).toBe(0);
  });

  it("ignores runs of another task that only touched this one, like the lead run that created it", () => {
    const timeline = buildHandoffTimeline({
      issueId: "i1",
      activity: [event("issue.created", 0, { status: "todo", assigneeAgentId: MIA }, "agent")],
      runs: [
        { ...run(PAUL, 0, 1), contextIssueId: "parent" },
        { ...run(MIA, 2, 6), contextIssueId: "i1" },
      ],
      current: { status: "done", assigneeAgentId: MIA, assigneeUserId: null },
      now: at(99),
    });
    expect(timeline.summary.workingMsByAgent).toEqual({ [MIA]: 4_000 });
    expect(timeline.runs.map((r) => r.agentId)).toEqual([MIA]);
  });

  it("falls back to the current state when the creation event is missing", () => {
    const timeline = buildHandoffTimeline({
      activity: [],
      runs: [run(MIA, 5, null, "running")],
      current: { status: "in_progress", assigneeAgentId: MIA, assigneeUserId: null, createdAt: iso(0) },
      now: at(10),
    });
    expect(timeline.segments.map((s) => [s.kind, s.from, s.to])).toEqual([
      ["queued", iso(0), iso(5)],
      ["working", iso(5), iso(10)],
    ]);
  });

  it("stays quick with 200 events and 100 runs", () => {
    const activity = [event("issue.created", 0, { status: "todo", assigneeAgentId: MIA }, "user")];
    const runs: HandoffRun[] = [];
    for (let i = 0; i < 100; i += 1) {
      const agent = i % 2 ? PAUL : MIA;
      activity.push(event("issue.updated", i * 10 + 1, { assigneeAgentId: agent, _previous: { assigneeAgentId: i % 2 ? MIA : PAUL } }));
      activity.push(event("issue.checked_out", i * 10 + 2, { status: "in_progress", agentId: agent }));
      runs.push(run(agent, i * 10 + 3, i * 10 + 8));
    }
    const started = performance.now();
    const timeline = buildHandoffTimeline({ activity, runs, current: { status: "in_progress", assigneeAgentId: PAUL, assigneeUserId: null }, now: at(1000) });
    const elapsed = performance.now() - started;
    expect(timeline.summary.handoffs).toBe(99);
    expect(timeline.runs).toHaveLength(100);
    expect(elapsed).toBeLessThan(50);
  });
});
