import type { Db } from "@paperclipai/db";
import { createBackgroundJobsModule, type BackgroundJobsModule } from "../modules/background-jobs/index.js";
import { logger } from "../middleware/logger.js";
import { heartbeatService } from "./heartbeat.js";
import { openLocalServiceLogFile } from "./local-service-supervisor.js";
import { sanitizeRuntimeServiceBaseEnv } from "./runtime-service-env.js";
import { resolveShell } from "./workspace-runtime.js";

export const BACKGROUND_JOB_FINISHED_WAKE_REASON = "background_job_finished";

const modules = new WeakMap<Db, BackgroundJobsModule>();

function maxRunningJobsFromEnv(): number | undefined {
  const value = Number(process.env.PAPERCLIP_MAX_BACKGROUND_JOBS);
  return Number.isFinite(value) && value >= 1 ? Math.floor(value) : undefined;
}

/**
 * The one background-job module of this server process for a database. Jobs and
 * their queue live in the process, so every route and the startup reconcile share it.
 */
export function backgroundJobsFor(db: Db, opts: { pluginWorkerManager?: unknown } = {}): BackgroundJobsModule {
  const existing = modules.get(db);
  if (existing) return existing;
  const heartbeat = heartbeatService(db, opts as Parameters<typeof heartbeatService>[1]);
  const created = createBackgroundJobsModule(db, {
    async wakeAssignee({ issueId, agentId, job }) {
      await heartbeat.wakeup(agentId, {
        source: "automation",
        triggerDetail: "system",
        reason: BACKGROUND_JOB_FINISHED_WAKE_REASON,
        payload: { issueId, backgroundJobId: job.id },
        idempotencyKey: `background-job:${job.id}`,
        contextSnapshot: {
          issueId,
          taskId: issueId,
          wakeReason: BACKGROUND_JOB_FINISHED_WAKE_REASON,
          backgroundJob: job,
        },
        requestedByActorType: "system",
        requestedByActorId: "background_jobs",
      });
    },
    log(level, message, fields) {
      logger[level](fields, message);
    },
    process: {
      shell: resolveShell(),
      env: sanitizeRuntimeServiceBaseEnv(process.env),
      openLog: (jobId) => openLocalServiceLogFile(`background-job-${jobId}`),
    },
    maxRunningJobs: maxRunningJobsFromEnv(),
  });
  modules.set(db, created);
  return created;
}
