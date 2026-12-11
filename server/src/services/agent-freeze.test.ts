import { describe, expect, it, vi } from "vitest";
import { AGENT_FREEZE_RESUME_MESSAGE, freezeAgentWork, resumeFrozenAgentWork } from "./agent-freeze.js";

function freezeDeps(runs: Array<{ id: string; issueId: string | null }>) {
  return {
    listRunningRuns: vi.fn(async () => runs),
    cancelRun: vi.fn(async () => ({})),
  };
}

function resumeDeps(runs: Array<{ id: string; issueId: string }>) {
  return {
    listFrozenRuns: vi.fn(async () => runs),
    markResumed: vi.fn(async () => true),
    wakeup: vi.fn(async (..._args: unknown[]): Promise<unknown> => ({ id: "wake-1" })),
  };
}

describe("freezeAgentWork", () => {
  it("stops each running run without letting recovery block its task", async () => {
    const d = freezeDeps([{ id: "run-1", issueId: "issue-1" }]);
    await freezeAgentWork(d, "agent-1", new Date("2026-12-11T21:00:00Z"));
    expect(d.cancelRun).toHaveBeenCalledWith("run-1", expect.stringMatching(/paused/i), expect.objectContaining({
      errorCode: "agent_paused",
      suppressImmediateRecovery: true,
      resultJson: { frozen: { at: "2026-12-11T21:00:00.000Z", issueId: "issue-1" } },
    }));
  });

  it("reports frozen runs and the tasks that will resume", async () => {
    const d = freezeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: null }]);
    const result = await freezeAgentWork(d, "agent-1", new Date());
    expect(result).toEqual({ frozenRunIds: ["run-1", "run-2"], resumeIssueIds: ["issue-1"] });
  });

  it("keeps going when one run cannot be stopped", async () => {
    const d = freezeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: "issue-2" }]);
    d.cancelRun.mockRejectedValueOnce(new Error("gone"));
    const result = await freezeAgentWork(d, "agent-1", new Date());
    expect(result.frozenRunIds).toEqual(["run-2"]);
    expect(result.resumeIssueIds).toEqual(["issue-2"]);
  });
});

describe("resumeFrozenAgentWork", () => {
  it("wakes the agent once per frozen task with a resume note", async () => {
    const d = resumeDeps([{ id: "run-1", issueId: "issue-1" }]);
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date("2026-12-11T21:00:00Z"));
    expect(d.markResumed).toHaveBeenCalledWith("run-1", new Date("2026-12-11T21:00:00Z"));
    expect(d.wakeup).toHaveBeenCalledTimes(1);
    const [agentId, options] = d.wakeup.mock.calls[0] as unknown as [string, Record<string, any>];
    expect(agentId).toBe("agent-1");
    expect(options).toMatchObject({
      reason: "resume_after_freeze",
      allowRunCoalescing: false,
      payload: { issueId: "issue-1", frozenRunId: "run-1" },
      contextSnapshot: {
        issueId: "issue-1",
        taskId: "issue-1",
        wakeReason: "resume_after_freeze",
        paperclipAgentMessage: { text: AGENT_FREEZE_RESUME_MESSAGE, source: "freeze" },
      },
    });
    expect(result).toEqual({ resumedIssueIds: ["issue-1"] });
  });

  it("wakes a task only once even if it was frozen twice", async () => {
    const d = resumeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: "issue-1" }]);
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date());
    expect(d.wakeup).toHaveBeenCalledTimes(1);
    expect(d.markResumed).toHaveBeenCalledTimes(2);
    expect(result.resumedIssueIds).toEqual(["issue-1"]);
  });

  it("skips a run another resume already claimed", async () => {
    const d = resumeDeps([{ id: "run-1", issueId: "issue-1" }]);
    d.markResumed.mockResolvedValueOnce(false);
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date());
    expect(d.wakeup).not.toHaveBeenCalled();
    expect(result.resumedIssueIds).toEqual([]);
  });

  it("keeps going when a wake is refused", async () => {
    const d = resumeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: "issue-2" }]);
    d.wakeup.mockRejectedValueOnce(new Error("refused"));
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date());
    expect(result.resumedIssueIds).toEqual(["issue-2"]);
  });
});
