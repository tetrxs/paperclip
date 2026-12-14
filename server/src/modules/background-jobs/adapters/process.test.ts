import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { BackgroundJobRecord, ProcessEnd } from "../application/ports.js";
import { createProcessJobRunner } from "./process.js";

const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true }))); });

async function runner() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "bg-job-"));
  dirs.push(dir);
  return {
    dir,
    run: createProcessJobRunner({
      shell: "/bin/sh",
      env: { PATH: process.env.PATH },
      async openLog(jobId) {
        const logPath = path.join(dir, `${jobId}.log`);
        const handle = await fs.open(logPath, "a+");
        return { handle, logPath, startOffset: (await handle.stat()).size };
      },
    }),
  };
}

function job(command: string, cwd: string, timeoutSec = 30): BackgroundJobRecord {
  return {
    id: `j${Math.random().toString(36).slice(2)}`, companyId: "c", issueId: "i", agentId: "a", startedByRunId: null,
    command, cwd, status: "running", timeoutSec, exitCode: null, outputTail: null,
    createdAt: new Date(), startedAt: new Date(), finishedAt: null,
  };
}

function ended(start: (onEnd: (end: ProcessEnd) => void) => Promise<unknown>) {
  return new Promise<ProcessEnd>((resolve) => { void start(resolve); });
}

describe("process job runner", () => {
  it("runs the command in the workspace and hands back exit code and output", async () => {
    const r = await runner();
    const end = await ended((onEnd) => r.run.start(job("pwd; echo out; echo err >&2; exit 3", r.dir), onEnd));
    expect(end).toMatchObject({ exitCode: 3, timedOut: false });
    expect(end.output).toContain(await fs.realpath(r.dir));
    expect(end.output).toContain("out");
    expect(end.output).toContain("err");
  });

  it("stops the whole command at its time limit", async () => {
    const r = await runner();
    const started = Date.now();
    const end = await ended((onEnd) => r.run.start(job("sleep 30 & sleep 30; echo never", r.dir, 1), onEnd));
    expect(end.timedOut).toBe(true);
    expect(end.output).not.toContain("never");
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
