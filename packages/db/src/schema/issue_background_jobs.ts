import { index, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents.js";
import { companies } from "./companies.js";
import { heartbeatRuns } from "./heartbeat_runs.js";
import { issues } from "./issues.js";

/**
 * A long command an agent started for its task before ending its run. The
 * process outlives the run; its end wakes the task's assignee with the exit
 * code and the end of the output. While it is queued or running, the job is
 * the task's next actor.
 */
export const issueBackgroundJobs = pgTable("issue_background_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  /** The agent that started the job; its end wakes the task's assignee at that time. */
  agentId: uuid("agent_id").references(() => agents.id, { onDelete: "set null" }),
  startedByRunId: uuid("started_by_run_id").references(() => heartbeatRuns.id, { onDelete: "set null" }),
  command: text("command").notNull(),
  cwd: text("cwd").notNull(),
  /** queued, running, succeeded, failed, timed_out, lost */
  status: text("status").notNull(),
  pid: integer("pid"),
  exitCode: integer("exit_code"),
  /** The last lines of the output, as handed to the woken agent. */
  outputTail: text("output_tail"),
  logPath: text("log_path"),
  timeoutSec: integer("timeout_sec").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, table => ({
  issueStatusIdx: index("issue_background_jobs_issue_status_idx").on(table.issueId, table.status),
  statusCreatedIdx: index("issue_background_jobs_status_created_idx").on(table.status, table.createdAt),
}));
