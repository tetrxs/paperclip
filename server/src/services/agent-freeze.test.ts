import { describe, expect, it, vi } from "vitest";
import { AGENT_FREEZE_RESUME_MESSAGE, freezeAgentWork, resumeFrozenAgentWork, FREEZE_RESUME_RETRY_DELAYS_MS } from "./agent-freeze.js";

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
    expect(result).toMatchObject({ frozenRunIds: ["run-1", "run-2"], resumeIssueIds: ["issue-1"], waitingRunIds: [] });
  });

  it("keeps going when one run cannot be stopped", async () => {
    const d = freezeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: "issue-2" }]);
    d.cancelRun.mockRejectedValueOnce(new Error("gone"));
    const result = await freezeAgentWork(d, "agent-1", new Date());
    expect(result.frozenRunIds).toEqual(["run-2"]);
    expect(result.resumeIssueIds).toEqual(["issue-2"]);
  });
});

describe("freezeAgentWork at a safe point", () => {
  const safePoint = (open: string | null, waited: { waitedForTool: string | null; timedOut: boolean }) => ({
    openTool: vi.fn(() => open),
    wait: vi.fn(async () => waited),
  });

  it("lets a running tool finish before freezing, without holding up the pause", async () => {
    const d = { ...freezeDeps([{ id: "run-1", issueId: "issue-1" }]), safePoint: safePoint("Bash", { waitedForTool: "Bash", timedOut: false }), limitMs: 120_000 };
    const result = await freezeAgentWork(d, "agent-1", new Date());
    expect(result.waitingRunIds).toEqual(["run-1"]);
    expect(result.resumeIssueIds).toEqual(["issue-1"]);
    await result.settled;
    expect(d.safePoint.wait).toHaveBeenCalledWith("run-1", 120_000);
    const resultJson = (d.cancelRun.mock.calls[0] as unknown as [string, string, { resultJson: any }])[2].resultJson;
    expect(resultJson.frozen).toMatchObject({ issueId: "issue-1", waitedForTool: "Bash" });
    expect(resultJson.frozen.interruptedTool).toBeUndefined();
  });

  it("lets the pause finish right after a late freeze", async () => {
    const afterLateFreeze = vi.fn(async () => true);
    const d = { ...freezeDeps([{ id: "run-1", issueId: "issue-1" }]), safePoint: safePoint("Bash", { waitedForTool: "Bash", timedOut: false }), afterLateFreeze };
    const result = await freezeAgentWork(d, "agent-1", new Date());
    await result.settled;
    expect(afterLateFreeze).toHaveBeenCalledWith("agent-1", "run-1");
    expect(d.cancelRun.mock.invocationCallOrder[0]).toBeLessThan(afterLateFreeze.mock.invocationCallOrder[0]);
  });

  it("freezes after the limit and names the tool that was cut off", async () => {
    const d = { ...freezeDeps([{ id: "run-1", issueId: "issue-1" }]), safePoint: safePoint("Bash", { waitedForTool: "Bash", timedOut: true }) };
    const result = await freezeAgentWork(d, "agent-1", new Date());
    await result.settled;
    const resultJson = (d.cancelRun.mock.calls[0] as unknown as [string, string, { resultJson: any }])[2].resultJson;
    expect(resultJson.frozen.interruptedTool).toBe("Bash");
  });

  it("leaves the run alone when the agent is resumed while its tool still runs", async () => {
    const d = { ...freezeDeps([{ id: "run-1", issueId: "issue-1" }]), safePoint: safePoint("Bash", { waitedForTool: "Bash", timedOut: false }), stillPaused: vi.fn(async () => false) };
    const result = await freezeAgentWork(d, "agent-1", new Date());
    await result.settled;
    expect(d.cancelRun).not.toHaveBeenCalled();
  });

  it("freezes at once between tools", async () => {
    const d = { ...freezeDeps([{ id: "run-1", issueId: "issue-1" }]), safePoint: safePoint(null, { waitedForTool: null, timedOut: false }) };
    const result = await freezeAgentWork(d, "agent-1", new Date());
    expect(result.frozenRunIds).toEqual(["run-1"]);
    expect(d.safePoint.wait).not.toHaveBeenCalled();
  });
});

describe("resumeFrozenAgentWork", () => {
  it("keeps trying when the task is not ready for the resume yet", async () => {
    const d = { ...resumeDeps([{ id: "run-1", issueId: "issue-1" }]), retryDelaysMs: [1, 1, 1], sleep: async () => {} };
    d.wakeup.mockRejectedValueOnce(new Error("busy")).mockRejectedValueOnce(new Error("busy"));
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date());
    expect(result.resumedIssueIds).toEqual([]);
    expect(result.retryingIssueIds).toEqual(["issue-1"]);
    await result.settled;
    expect(d.wakeup).toHaveBeenCalledTimes(3);
    const keys = d.wakeup.mock.calls.map((call) => (call[1] as { idempotencyKey: string }).idempotencyKey);
    expect(keys).toEqual(["resume_after_freeze:run-1", "resume_after_freeze:run-1:1", "resume_after_freeze:run-1:2"]);
  });


  it("tells the agent which tool was cut off", async () => {
    const d = resumeDeps([{ id: "run-1", issueId: "issue-1", interruptedTool: "Bash" } as any]);
    await resumeFrozenAgentWork(d, "agent-1", new Date());
    const [, options] = d.wakeup.mock.calls[0] as unknown as [string, Record<string, any>];
    expect(options.contextSnapshot.paperclipAgentMessage.text).toMatch(/Bash call was still running/);
  });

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
    expect(result).toMatchObject({ resumedIssueIds: ["issue-1"], retryingIssueIds: [] });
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
    const d = { ...resumeDeps([{ id: "run-1", issueId: "issue-1" }, { id: "run-2", issueId: "issue-2" }]), retryDelaysMs: [] };
    d.wakeup.mockRejectedValueOnce(new Error("refused"));
    const result = await resumeFrozenAgentWork(d, "agent-1", new Date());
    expect(result.resumedIssueIds).toEqual(["issue-2"]);
  });
});

describe("resume retry pace (G1)", () => {
  it("keeps trying often enough to follow the agent within seconds, for about three minutes", () => {
    const total = FREEZE_RESUME_RETRY_DELAYS_MS.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThanOrEqual(180_000);
    expect(Math.max(...FREEZE_RESUME_RETRY_DELAYS_MS)).toBeLessThanOrEqual(2_000);
  });
});
