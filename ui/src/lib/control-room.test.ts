import { describe, expect, it } from "vitest";
import { buildControlRoomTiles, summarizeControlRoom, type ControlRoomInput } from "./control-room";

const agent = (id: string, name: string, status = "idle", pauseReason: string | null = null) => ({
  id,
  name,
  status,
  pauseReason,
  title: null,
  role: "general",
  appearance: null,
});

function input(overrides: Partial<ControlRoomInput> = {}): ControlRoomInput {
  return {
    agents: [agent("a1", "Lena"), agent("a2", "Mia")],
    liveRuns: [],
    costsByAgent: [],
    pendingApprovals: [],
    openIssues: [],
    waitingReasons: new Map(),
    liveSteps: new Map(),
    ...overrides,
  };
}

describe("buildControlRoomTiles", () => {
  it("keeps the agent order and drops terminated agents", () => {
    const tiles = buildControlRoomTiles(input({
      agents: [agent("a1", "Lena"), agent("a3", "Old", "terminated"), agent("a2", "Mia")],
    }));
    expect(tiles.map((tile) => tile.name)).toEqual(["Lena", "Mia"]);
  });

  it("shows a working agent with its task, current step and cost today", () => {
    const tiles = buildControlRoomTiles(input({
      liveRuns: [{ id: "r1", agentId: "a2", issueId: "i1", status: "running", createdAt: "2026-12-11T10:00:00Z" }],
      openIssues: [{ id: "i1", identifier: "LAB-7", title: "Post zur Messe", status: "in_progress", assigneeAgentId: "a2", updatedAt: "2026-12-11T10:00:00Z" }],
      liveSteps: new Map([["i1", { text: "Write · posts/messe.md", family: "edit" as const }]]),
      costsByAgent: [{ agentId: "a2", costCents: 91 }],
    }));
    expect(tiles[1]).toMatchObject({
      state: "working",
      task: { id: "i1", identifier: "LAB-7", title: "Post zur Messe" },
      step: "Write · posts/messe.md",
      costCents: 91,
    });
    expect(tiles[0]).toMatchObject({ state: "idle", task: null, costCents: 0 });
  });

  it("names paused agents, with the budget as the reason when it is one", () => {
    const tiles = buildControlRoomTiles(input({
      agents: [agent("a1", "Lena", "paused", "manual"), agent("a2", "Mia", "paused", "budget")],
    }));
    // The chip already says "Paused"; only a reason adds a line.
    expect(tiles[0]).toMatchObject({ state: "paused", detail: null });
    expect(tiles[1]).toMatchObject({ state: "paused", detail: "Paused: budget used up" });
  });

  it("marks agents in error and agents whose last run failed", () => {
    const tiles = buildControlRoomTiles(input({
      agents: [agent("a1", "Lena", "error"), agent("a2", "Mia")],
      openIssues: [{ id: "i2", identifier: "LAB-8", title: "Export", status: "in_progress", assigneeAgentId: "a2", updatedAt: "2026-12-11T10:00:00Z" }],
      waitingReasons: new Map([["i2", { issueId: "i2", kind: "run_failed" as const, since: null, until: null, agentName: "Mia", owner: "board" as const }]]),
    }));
    expect(tiles[0].state).toBe("error");
    expect(tiles[1]).toMatchObject({ state: "error", task: { identifier: "LAB-8" }, detail: "Mia's last run failed" });
  });

  it("shows waiting agents with the reason of their task and their open approvals", () => {
    const tiles = buildControlRoomTiles(input({
      pendingApprovals: [{ id: "ap1", requestedByAgentId: "a2" }, { id: "ap2", requestedByAgentId: "a2" }],
      openIssues: [
        { id: "i3", identifier: "LAB-9", title: "Newsletter", status: "blocked", assigneeAgentId: "a2", updatedAt: "2026-12-11T09:00:00Z" },
        { id: "i4", identifier: "LAB-10", title: "Plan", status: "todo", assigneeAgentId: "a1", updatedAt: "2026-12-11T09:00:00Z" },
      ],
      waitingReasons: new Map([
        ["i3", { issueId: "i3", kind: "approval" as const, since: null, until: null, approvalTitle: "Newsletter senden?", owner: "board" as const }],
      ]),
    }));
    expect(tiles[1]).toMatchObject({
      state: "waiting",
      pendingApprovals: 2,
      task: { identifier: "LAB-9" },
      detail: "Waiting for approval: Newsletter senden?",
    });
    // A todo task without a reason is the next task, not a wait.
    expect(tiles[0]).toMatchObject({ state: "idle", task: { identifier: "LAB-10" }, detail: "Next: LAB-10" });
  });

  it("treats a queued run as waiting for its turn", () => {
    const tiles = buildControlRoomTiles(input({
      liveRuns: [{ id: "r2", agentId: "a1", issueId: "i5", status: "queued", createdAt: "2026-12-11T10:00:00Z" }],
      openIssues: [{ id: "i5", identifier: "LAB-11", title: "Bericht", status: "todo", assigneeAgentId: "a1", updatedAt: "2026-12-11T10:00:00Z" }],
    }));
    expect(tiles[0]).toMatchObject({ state: "waiting", task: { identifier: "LAB-11" }, detail: "Queued" });
  });
});

describe("summarizeControlRoom", () => {
  it("counts the states and adds up today's cost", () => {
    const summary = summarizeControlRoom([
      { state: "working", costCents: 10 },
      { state: "working", costCents: 5 },
      { state: "paused", costCents: 0 },
      { state: "error", costCents: 1 },
    ] as never);
    expect(summary).toEqual({ working: 2, waiting: 0, idle: 0, paused: 1, error: 1, costCents: 16 });
  });
});
