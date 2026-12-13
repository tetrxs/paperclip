import { and, desc, eq, gt, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { agents, heartbeatRuns, issueComments, issues, mentionDeliveries, type Db } from "@paperclipai/db";
import type { ExchangeRow } from "../domain/policy.js";
import type { DeferredMention, MentionAgent, MentionComment, MentionIssue, NewMentionDelivery } from "../application/ports.js";

/** Delivery rows read for the loop limit; more than the limit needs, few enough to stay cheap. */
const EXCHANGE_WINDOW = 200;

export function createPostgresMentionStore(db: Db) {
  return {
    async readComment(commentId: string): Promise<MentionComment | null> {
      const [row] = await db
        .select({
          id: issueComments.id,
          issueId: issueComments.issueId,
          body: issueComments.body,
          authorAgentId: issueComments.authorAgentId,
          authorUserId: issueComments.authorUserId,
        })
        .from(issueComments)
        .where(eq(issueComments.id, commentId))
        .limit(1);
      return row ?? null;
    },
    async readIssue(issueId: string): Promise<MentionIssue | null> {
      const [row] = await db
        .select({
          id: issues.id,
          companyId: issues.companyId,
          identifier: issues.identifier,
          title: issues.title,
          status: issues.status,
          assigneeAgentId: issues.assigneeAgentId,
        })
        .from(issues)
        .where(eq(issues.id, issueId))
        .limit(1);
      return row ?? null;
    },
    async listAgents(companyId: string): Promise<MentionAgent[]> {
      return db
        .select({ id: agents.id, name: agents.name, status: agents.status, reportsTo: agents.reportsTo })
        .from(agents)
        .where(eq(agents.companyId, companyId));
    },
    async listBusyAgents(issueId: string): Promise<Set<string>> {
      const rows = await db
        .selectDistinct({ agentId: mentionDeliveries.agentId })
        .from(mentionDeliveries)
        .innerJoin(heartbeatRuns, eq(heartbeatRuns.id, mentionDeliveries.runId))
        .where(and(
          eq(mentionDeliveries.issueId, issueId),
          eq(mentionDeliveries.status, "delivered"),
          inArray(heartbeatRuns.status, ["queued", "running", "scheduled_retry"]),
        ));
      return new Set(rows.map((row) => row.agentId));
    },
    async listExchangeRows(issueId: string): Promise<ExchangeRow[]> {
      const [lastHuman] = await db
        .select({ createdAt: issueComments.createdAt })
        .from(issueComments)
        .where(and(eq(issueComments.issueId, issueId), isNotNull(issueComments.authorUserId)))
        .orderBy(desc(issueComments.createdAt))
        .limit(1);
      return db
        .select({
          commentId: mentionDeliveries.commentId,
          authorAgentId: mentionDeliveries.authorAgentId,
          issueStatus: mentionDeliveries.issueStatus,
          reason: mentionDeliveries.reason,
        })
        .from(mentionDeliveries)
        .where(and(
          eq(mentionDeliveries.issueId, issueId),
          lastHuman ? gt(mentionDeliveries.createdAt, lastHuman.createdAt) : undefined,
        ))
        .orderBy(desc(mentionDeliveries.createdAt))
        .limit(EXCHANGE_WINDOW);
    },
    async recordDeliveries(rows: NewMentionDelivery[]): Promise<string[]> {
      if (rows.length === 0) return [];
      const inserted = await db.insert(mentionDeliveries).values(rows).returning({ id: mentionDeliveries.id });
      return inserted.map((row) => row.id);
    },
    async markDelivered(ids: string[], runId: string): Promise<void> {
      if (ids.length === 0) return;
      await db
        .update(mentionDeliveries)
        .set({ status: "delivered", runId, deliveredAt: new Date() })
        .where(inArray(mentionDeliveries.id, ids));
    },
    async markFailed(ids: string[], detail: string): Promise<void> {
      if (ids.length === 0) return;
      await db
        .update(mentionDeliveries)
        .set({ status: "failed", reason: sql`${mentionDeliveries.reason} || ': ' || ${detail.slice(0, 500)}` })
        .where(inArray(mentionDeliveries.id, ids));
    },
    async listDeferred(issueId: string, agentId: string): Promise<DeferredMention[]> {
      return db
        .select({ id: mentionDeliveries.id, commentId: mentionDeliveries.commentId })
        .from(mentionDeliveries)
        .where(and(
          eq(mentionDeliveries.issueId, issueId),
          eq(mentionDeliveries.agentId, agentId),
          eq(mentionDeliveries.status, "deferred"),
          ne(mentionDeliveries.reason, "loop_escalation"),
        ))
        .orderBy(mentionDeliveries.createdAt);
    },
    async findDeliveryByRun(runId: string) {
      const [row] = await db
        .select({ companyId: mentionDeliveries.companyId, issueId: mentionDeliveries.issueId, agentId: mentionDeliveries.agentId })
        .from(mentionDeliveries)
        .where(eq(mentionDeliveries.runId, runId))
        .limit(1);
      return row ?? null;
    },
  };
}
