import { finishedJobSnapshot, jobsToStart, outputTail, statusForExit } from "../domain/jobs.js";
import type { BackgroundJobPorts, BackgroundJobRecord, NewBackgroundJob, ProcessEnd } from "./ports.js";

const CLOSED_ISSUE_STATUSES = new Set(["done", "cancelled"]);
export const LOST_JOB_NOTE = "Paperclip restarted while the job ran; its result is unknown. Start it again if it is still needed.";

/**
 * Runs long commands outside agent runs. A job starts at once when the server
 * has room and waits in a queue otherwise; its end wakes the task's assignee.
 */
export function createBackgroundJobs(ports: BackgroundJobPorts) {
  // One pump at a time in this process, so the running count never overshoots the limit.
  let pumping: Promise<void> = Promise.resolve();

  async function notify(job: BackgroundJobRecord) {
    const issue = await ports.readIssue(job.issueId);
    if (!issue || CLOSED_ISSUE_STATUSES.has(issue.status) || !issue.assigneeAgentId) {
      ports.log("info", "background job ended without anyone to wake", { jobId: job.id, issueId: job.issueId, issueStatus: issue?.status ?? null });
      return;
    }
    await ports.wakeAssignee({
      companyId: job.companyId,
      issueId: job.issueId,
      agentId: issue.assigneeAgentId,
      job: finishedJobSnapshot({ id: job.id, command: job.command, status: job.status, exitCode: job.exitCode, outputTail: job.outputTail ?? "" }),
    });
  }

  async function finish(jobId: string, end: ProcessEnd) {
    const finished = await ports.markFinished(jobId, {
      status: statusForExit(end),
      exitCode: end.exitCode,
      outputTail: outputTail(end.output),
      finishedAt: ports.now(),
    });
    if (finished) await notify(finished);
  }

  async function startOne(job: BackgroundJobRecord) {
    // Claim first: a second pump in another process must not start the same job.
    if (!(await ports.markRunning(job.id, ports.now()))) return;
    try {
      const started = await ports.start(job, (end) => {
        void finish(job.id, end)
          .catch((err) => ports.log("warn", "background job end not recorded", { jobId: job.id, error: String(err) }))
          .finally(() => void pump());
      });
      await ports.recordProcess(job.id, started);
    } catch (err) {
      await finish(job.id, { exitCode: null, timedOut: false, output: `The job could not start: ${err instanceof Error ? err.message : String(err)}` });
    }
  }

  function pump(): Promise<void> {
    pumping = pumping.then(async () => {
      const [queued, running] = await Promise.all([ports.listQueued(), ports.countRunning()]);
      for (const job of jobsToStart(queued, running, ports.maxRunningJobs())) await startOne(job);
    }).catch((err) => ports.log("warn", "background job queue not advanced", { error: String(err) }));
    return pumping;
  }

  return {
    /** Records the job, starts it when there is room, and returns it as it stands then. */
    async start(input: NewBackgroundJob): Promise<BackgroundJobRecord> {
      const job = await ports.insert(input);
      await pump();
      return (await ports.get(job.id)) ?? job;
    },
    pump,
    /**
     * After a restart Paperclip no longer owns the processes of running jobs: they end
     * as lost and wake their assignee. Queued jobs start as usual.
     */
    async reconcileOnStartup() {
      for (const job of await ports.listRunning()) {
        const lost = await ports.markFinished(job.id, { status: "lost", exitCode: null, outputTail: LOST_JOB_NOTE, finishedAt: ports.now() });
        if (lost) await notify(lost).catch((err) => ports.log("warn", "lost background job not reported", { jobId: job.id, error: String(err) }));
      }
      await pump();
    },
  };
}

export type BackgroundJobs = ReturnType<typeof createBackgroundJobs>;
