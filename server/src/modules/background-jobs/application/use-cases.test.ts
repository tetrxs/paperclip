import { describe, expect, it } from "vitest";
import type { BackgroundJobPorts, BackgroundJobRecord, ProcessEnd } from "./ports.js";
import { createBackgroundJobs, LOST_JOB_NOTE } from "./use-cases.js";

function harness(opts: { limit?: number; issueStatus?: string; assignee?: string | null } = {}) {
  const jobs = new Map<string, BackgroundJobRecord>();
  const ends = new Map<string, (end: ProcessEnd) => void>();
  const wakes: Array<{ agentId: string; job: { id: string; status: string; exitCode: number | null; outputTail: string } }> = [];
  let seq = 0;
  let clock = 0;
  const issue = { companyId: "c1", status: opts.issueStatus ?? "in_progress", assigneeAgentId: opts.assignee === undefined ? "a1" : opts.assignee };
  const ports: BackgroundJobPorts = {
    async insert(input) {
      const job: BackgroundJobRecord = {
        ...input, id: `j${++seq}`, status: "queued", exitCode: null, outputTail: null,
        createdAt: new Date(++clock), startedAt: null, finishedAt: null,
      };
      jobs.set(job.id, job);
      return { ...job };
    },
    async listQueued() { return [...jobs.values()].filter((j) => j.status === "queued").map((j) => ({ ...j })); },
    async countRunning() { return [...jobs.values()].filter((j) => j.status === "running").length; },
    async listRunning() { return [...jobs.values()].filter((j) => j.status === "running").map((j) => ({ ...j })); },
    async markRunning(id, startedAt) {
      const job = jobs.get(id);
      if (!job || job.status !== "queued") return false;
      Object.assign(job, { status: "running", startedAt });
      return true;
    },
    async recordProcess() {},
    async markFinished(id, input) {
      const job = jobs.get(id);
      if (!job || !["queued", "running"].includes(job.status)) return null;
      Object.assign(job, input);
      return { ...job };
    },
    async get(id) { const job = jobs.get(id); return job ? { ...job } : null; },
    async readIssue() { return issue; },
    async start(job, onEnd) { ends.set(job.id, onEnd); return { pid: 100 + seq, logPath: `/logs/${job.id}.log` }; },
    async wakeAssignee(input) { wakes.push({ agentId: input.agentId, job: input.job }); },
    maxRunningJobs: () => opts.limit ?? 2,
    now: () => new Date(++clock),
    log: () => {},
  };
  const svc = createBackgroundJobs(ports);
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const input = (command: string) => ({ companyId: "c1", issueId: "i1", agentId: "a1", startedByRunId: "r1", command, cwd: "/w", timeoutSec: 60 });
  return { svc, jobs, ends, wakes, settle, input, issue };
}

describe("background jobs", () => {
  it("starts a job at once and wakes the assignee with exit code and output tail when it ends", async () => {
    const h = harness();
    const job = await h.svc.start(h.input("pnpm test"));
    expect(job.status).toBe("running");
    h.ends.get(job.id)!({ exitCode: 0, timedOut: false, output: "building\nTests: 42 passed\n" });
    await h.settle();
    expect(h.jobs.get(job.id)!.status).toBe("succeeded");
    expect(h.wakes).toEqual([{ agentId: "a1", job: { id: job.id, command: "pnpm test", status: "succeeded", exitCode: 0, outputTail: "building\nTests: 42 passed" } }]);
  });

  it("queues jobs beyond the server limit and starts the next one when a job ends", async () => {
    const h = harness({ limit: 1 });
    const first = await h.svc.start(h.input("one"));
    const second = await h.svc.start(h.input("two"));
    expect([first.status, second.status]).toEqual(["running", "queued"]);
    h.ends.get(first.id)!({ exitCode: 1, timedOut: false, output: "boom" });
    await h.settle(); await h.settle();
    expect(h.jobs.get(first.id)!.status).toBe("failed");
    expect(h.jobs.get(second.id)!.status).toBe("running");
  });

  it("reports a timed-out job as timed out", async () => {
    const h = harness();
    const job = await h.svc.start(h.input("sleep 1000"));
    h.ends.get(job.id)!({ exitCode: null, timedOut: true, output: "" });
    await h.settle();
    expect(h.wakes[0]?.job.status).toBe("timed_out");
  });

  it("wakes the assignee at the end, not the agent that started the job", async () => {
    const h = harness({ assignee: "a2" });
    const job = await h.svc.start(h.input("x"));
    h.ends.get(job.id)!({ exitCode: 0, timedOut: false, output: "" });
    await h.settle();
    expect(h.wakes.map((w) => w.agentId)).toEqual(["a2"]);
  });

  it("wakes nobody when the task is closed by then", async () => {
    const h = harness({ issueStatus: "done" });
    const job = await h.svc.start(h.input("x"));
    h.ends.get(job.id)!({ exitCode: 0, timedOut: false, output: "" });
    await h.settle();
    expect(h.wakes).toEqual([]);
    expect(h.jobs.get(job.id)!.status).toBe("succeeded");
  });

  it("ends running jobs as lost after a restart and tells the assignee", async () => {
    const h = harness();
    const job = await h.svc.start(h.input("x"));
    await h.svc.reconcileOnStartup();
    expect(h.jobs.get(job.id)!.status).toBe("lost");
    expect(h.wakes[0]?.job).toMatchObject({ status: "lost", outputTail: LOST_JOB_NOTE });
    // The old process ending later changes nothing.
    h.ends.get(job.id)!({ exitCode: 0, timedOut: false, output: "" });
    await h.settle();
    expect(h.jobs.get(job.id)!.status).toBe("lost");
    expect(h.wakes).toHaveLength(1);
  });
});
