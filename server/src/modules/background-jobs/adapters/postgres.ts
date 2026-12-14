import { and, eq, inArray, sql } from "drizzle-orm";
import { issueBackgroundJobs, issues, type Db } from "@paperclipai/db";
import type { BackgroundJobStatus } from "../domain/jobs.js";
import type { BackgroundJobRecord, BackgroundJobStore, NewBackgroundJob } from "../application/ports.js";

type Row = typeof issueBackgroundJobs.$inferSelect;

function toRecord(row: Row): BackgroundJobRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    issueId: row.issueId,
    agentId: row.agentId,
    startedByRunId: row.startedByRunId,
    command: row.command,
    cwd: row.cwd,
    status: row.status as BackgroundJobStatus,
    timeoutSec: row.timeoutSec,
    exitCode: row.exitCode,
    outputTail: row.outputTail,
    createdAt: row.createdAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

export function createPostgresBackgroundJobStore(db: Db): BackgroundJobStore & {
  listForIssue(issueId: string): Promise<BackgroundJobRecord[]>;
  hasOpenJob(issueId: string): Promise<boolean>;
} {
  return {
    async insert(job: NewBackgroundJob) {
      const [row] = await db.insert(issueBackgroundJobs).values({ ...job, status: "queued" }).returning();
      return toRecord(row!);
    },
    async listQueued() {
      return (await db.select().from(issueBackgroundJobs).where(eq(issueBackgroundJobs.status, "queued"))).map(toRecord);
    },
    async countRunning() {
      const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(issueBackgroundJobs)
        .where(eq(issueBackgroundJobs.status, "running"));
      return row?.n ?? 0;
    },
    async listRunning() {
      return (await db.select().from(issueBackgroundJobs).where(eq(issueBackgroundJobs.status, "running"))).map(toRecord);
    },
    async markRunning(id, startedAt) {
      const rows = await db.update(issueBackgroundJobs).set({ status: "running", startedAt })
        .where(and(eq(issueBackgroundJobs.id, id), eq(issueBackgroundJobs.status, "queued")))
        .returning({ id: issueBackgroundJobs.id });
      return rows.length > 0;
    },
    async recordProcess(id, input) {
      await db.update(issueBackgroundJobs).set({ pid: input.pid, logPath: input.logPath }).where(eq(issueBackgroundJobs.id, id));
    },
    async markFinished(id, input) {
      const [row] = await db.update(issueBackgroundJobs).set(input)
        .where(and(eq(issueBackgroundJobs.id, id), inArray(issueBackgroundJobs.status, ["queued", "running"])))
        .returning();
      return row ? toRecord(row) : null;
    },
    async get(id) {
      const [row] = await db.select().from(issueBackgroundJobs).where(eq(issueBackgroundJobs.id, id));
      return row ? toRecord(row) : null;
    },
    async readIssue(issueId) {
      const [row] = await db.select({ companyId: issues.companyId, status: issues.status, assigneeAgentId: issues.assigneeAgentId })
        .from(issues).where(eq(issues.id, issueId));
      return row ?? null;
    },
    async listForIssue(issueId) {
      return (await db.select().from(issueBackgroundJobs).where(eq(issueBackgroundJobs.issueId, issueId))
        .orderBy(issueBackgroundJobs.createdAt)).map(toRecord);
    },
    async hasOpenJob(issueId) {
      const [row] = await db.select({ id: issueBackgroundJobs.id }).from(issueBackgroundJobs)
        .where(and(eq(issueBackgroundJobs.issueId, issueId), inArray(issueBackgroundJobs.status, ["queued", "running"]))).limit(1);
      return Boolean(row);
    },
  };
}
