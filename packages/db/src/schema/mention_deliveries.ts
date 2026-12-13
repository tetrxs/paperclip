import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { agents } from "./agents.js";
import { companies } from "./companies.js";
import { heartbeatRuns } from "./heartbeat_runs.js";
import { issueComments } from "./issue_comments.js";
import { issues } from "./issues.js";

/**
 * One row per agent a comment mentions, so no mention is lost silently: it is
 * delivered now, deferred until the agent's current mention run on the issue
 * ends, or kept with the reason it reached nobody. Survives a restart.
 */
export const mentionDeliveries = pgTable("mention_deliveries", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  agentId: uuid("agent_id").notNull().references(() => agents.id, { onDelete: "cascade" }),
  /** Null for a system wake (the manager woken at the loop limit). */
  commentId: uuid("comment_id").references(() => issueComments.id, { onDelete: "set null" }),
  authorAgentId: uuid("author_agent_id").references(() => agents.id, { onDelete: "set null" }),
  authorUserId: text("author_user_id"),
  /** deferred, delivered, denied, skipped, failed */
  status: text("status").notNull(),
  /** Why: mentioned, deferred, loop_limit, loop_escalation, agent_paused, denial permission, error text. */
  reason: text("reason").notNull(),
  /** The issue's status when the mention arrived; a change counts as progress for the loop limit. */
  issueStatus: text("issue_status").notNull(),
  runId: uuid("run_id").references(() => heartbeatRuns.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
}, table => ({
  issueAgentStatusIdx: index("mention_deliveries_issue_agent_status_idx").on(table.issueId, table.agentId, table.status),
  runIdx: index("mention_deliveries_run_idx").on(table.runId),
  companyIssueCreatedIdx: index("mention_deliveries_company_issue_created_idx").on(table.companyId, table.issueId, table.createdAt),
}));
