/** A long command an agent started for its task; it outlives the agent's run. */
export type BackgroundJobStatus = "queued" | "running" | "succeeded" | "failed" | "timed_out" | "lost";

export const OPEN_JOB_STATUSES: readonly BackgroundJobStatus[] = ["queued", "running"];

export const DEFAULT_JOB_TIMEOUT_SEC = 4 * 60 * 60;
export const MAX_JOB_TIMEOUT_SEC = 24 * 60 * 60;
export const DEFAULT_MAX_RUNNING_JOBS = 2;
export const OUTPUT_TAIL_MAX_LINES = 40;
export const OUTPUT_TAIL_MAX_CHARS = 4000;

export interface FinishedJob {
  id: string;
  command: string;
  status: BackgroundJobStatus;
  exitCode: number | null;
  outputTail: string;
}

/** How a process end reads as a job status. The timeout guard wins over the exit code it causes. */
export function statusForExit(input: { exitCode: number | null; timedOut: boolean }): BackgroundJobStatus {
  if (input.timedOut) return "timed_out";
  return input.exitCode === 0 ? "succeeded" : "failed";
}

/** The end of the output as handed to the woken agent: the last lines, capped in size. */
export function outputTail(text: string, maxLines = OUTPUT_TAIL_MAX_LINES, maxChars = OUTPUT_TAIL_MAX_CHARS): string {
  const lines = text.replace(/\s+$/, "").split(/\r?\n/);
  let tail = lines.slice(-maxLines).join("\n");
  if (tail.length > maxChars) tail = tail.slice(tail.length - maxChars);
  return tail;
}

/** The guard against a job that never ends; a request may ask for less or more within the bound. */
export function clampTimeoutSec(requested: unknown): number {
  const value = typeof requested === "number" && Number.isFinite(requested) ? Math.floor(requested) : DEFAULT_JOB_TIMEOUT_SEC;
  return Math.min(Math.max(value, 1), MAX_JOB_TIMEOUT_SEC);
}

/** Queued jobs that may start now, oldest first, so the server never runs more than the limit at once. */
export function jobsToStart<T extends { id: string; createdAt: Date }>(queued: T[], runningCount: number, limit: number): T[] {
  const free = Math.max(0, limit - runningCount);
  return [...queued].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).slice(0, free);
}

/** What the woken assignee is told; `contextSnapshot.backgroundJob` carries it into the wake payload. */
export function finishedJobSnapshot(job: FinishedJob) {
  return {
    id: job.id,
    command: job.command,
    status: job.status,
    exitCode: job.exitCode,
    outputTail: job.outputTail,
  };
}
