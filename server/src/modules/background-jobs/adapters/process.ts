import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import type { BackgroundJobRunner } from "../application/ports.js";

const KILL_GRACE_MS = 10_000;
const OUTPUT_READ_BYTES = 64 * 1024;

export interface ProcessRunnerOptions {
  shell: string;
  env: NodeJS.ProcessEnv;
  /** Opens the job's append-only output file; the child writes to it directly. */
  openLog(jobId: string): Promise<{ handle: fs.FileHandle; logPath: string; startOffset: number }>;
}

async function readEnd(logPath: string, startOffset: number): Promise<string> {
  const handle = await fs.open(logPath, "r");
  try {
    const { size } = await handle.stat();
    const from = Math.max(startOffset, size - OUTPUT_READ_BYTES);
    const buffer = Buffer.alloc(size - from);
    await handle.read(buffer, 0, buffer.length, from);
    return buffer.toString("utf8");
  } finally {
    await handle.close();
  }
}

/**
 * Runs a job in its own process group with output to a file, so a timeout can stop
 * the whole command tree and the output survives the process.
 */
export function createProcessJobRunner(options: ProcessRunnerOptions): BackgroundJobRunner {
  return {
    async start(job, onEnd) {
      const { handle, logPath, startOffset } = await options.openLog(job.id);
      let child;
      try {
        child = spawn(options.shell, ["-lc", job.command], {
          cwd: job.cwd,
          env: options.env,
          detached: true,
          stdio: ["ignore", handle.fd, handle.fd],
        });
      } finally {
        await handle.close();
      }
      let timedOut = false;
      let ended = false;
      const killGroup = (signal: NodeJS.Signals) => {
        try { if (child.pid) process.kill(-child.pid, signal); } catch { /* already gone */ }
      };
      const timer = setTimeout(() => {
        timedOut = true;
        killGroup("SIGTERM");
        setTimeout(() => killGroup("SIGKILL"), KILL_GRACE_MS).unref();
      }, job.timeoutSec * 1000);
      timer.unref();
      const end = (exitCode: number | null, extra = "") => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        void readEnd(logPath, startOffset)
          .catch(() => "")
          .then((output) => onEnd({ exitCode, timedOut, output: output + extra }));
      };
      child.on("error", (err) => end(null, `\n${err.message}`));
      child.on("exit", (code) => end(code));
      return { pid: child.pid ?? null, logPath };
    },
  };
}
