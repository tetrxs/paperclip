import type { Db } from "@paperclipai/db";
import { createPostgresBackgroundJobStore } from "./adapters/postgres.js";
import { createProcessJobRunner, type ProcessRunnerOptions } from "./adapters/process.js";
import type { BackgroundJobPorts } from "./application/ports.js";
import { createBackgroundJobs } from "./application/use-cases.js";
import { DEFAULT_MAX_RUNNING_JOBS } from "./domain/jobs.js";

export type { BackgroundJobRecord } from "./application/ports.js";
export { clampTimeoutSec, DEFAULT_MAX_RUNNING_JOBS, type BackgroundJobStatus } from "./domain/jobs.js";

/** What the module needs from the rest of the server; `app.ts` passes the real services. */
export interface BackgroundJobsHost {
  wakeAssignee: BackgroundJobPorts["wakeAssignee"];
  log: BackgroundJobPorts["log"];
  process: ProcessRunnerOptions;
  /** Heavy jobs the server runs at once; more wait in the queue. */
  maxRunningJobs?: number;
}

export type BackgroundJobsDeps = {
  /** Overrides the process runner; a test passes a fake. */
  runner?: Pick<BackgroundJobPorts, "start">;
};

/**
 * Long commands of a task outside agent runs: start, queue, and wake the
 * assignee when a job ends. `app.ts` builds it once; `index.ts` reconciles at start.
 */
export function createBackgroundJobsModule(db: Db, host: BackgroundJobsHost, deps: BackgroundJobsDeps = {}) {
  const store = createPostgresBackgroundJobStore(db);
  const runner = deps.runner ?? createProcessJobRunner(host.process);
  const limit = Math.max(1, host.maxRunningJobs ?? DEFAULT_MAX_RUNNING_JOBS);
  const jobs = createBackgroundJobs({
    ...store,
    start: runner.start,
    wakeAssignee: host.wakeAssignee,
    maxRunningJobs: () => limit,
    now: () => new Date(),
    log: host.log,
  });
  return {
    ...jobs,
    listForIssue: store.listForIssue,
    hasOpenJob: store.hasOpenJob,
  };
}

export type BackgroundJobsModule = ReturnType<typeof createBackgroundJobsModule>;
