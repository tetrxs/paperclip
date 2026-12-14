import { and, desc, eq, gt, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { agentWakeupRequests, agents, heartbeatRuns, issueComments, issues, mentionDeliveries, type Db } from "@paperclipai/db";
import type { ExchangeRow } from "../domain/policy.js";
import type { DeferredMention, MentionAgent, MentionComment, MentionIssue, NewMentionDelivery } from "../application/ports.js";

/** Delivery rows read for the loop limit; more than the limit needs, few enough to stay cheap. */
const EXCHANGE_WINDOW = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE_RUN_STATUSES = ["queued", "running", "scheduled_retry"];
/** Paperclip holds a wake with this status until the current run on its issue ends. */
const HELD_WAKE_STATUS = "deferred_issue_execution";

function readDeliveryIds(context: unknown): string[] {
  const ids = (context as { mentionDeliveryIds?: unknown } | null)?.mentionDeliveryIds;
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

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
      // A mention run on the issue, a mention wake Paperclip still holds for it,
      // or a mention run started without the issue (closed issue) for a row of it.
      const [bound, held, unbound] = await Promise.all([
        db.selectDistinct({ agentId: heartbeatRuns.agentId }).from(heartbeatRuns).where(and(
          inArray(heartbeatRuns.status, ACTIVE_RUN_STATUSES),
          sql`${heartbeatRuns.contextSnapshot} ->> 'wakeReason' = 'mention'`,
          sql`${heartbeatRuns.contextSnapshot} ->> 'issueId' = ${issueId}`,
        )),
        db.selectDistinct({ agentId: agentWakeupRequests.agentId }).from(agentWakeupRequests).where(and(
          eq(agentWakeupRequests.status, HELD_WAKE_STATUS),
          sql`${agentWakeupRequests.payload} ? 'mentionDeliveryIds'`,
          sql`${agentWakeupRequests.payload} ->> 'issueId' = ${issueId}`,
        )),
        db.selectDistinct({ agentId: mentionDeliveries.agentId }).from(mentionDeliveries)
          .innerJoin(heartbeatRuns, eq(heartbeatRuns.id, mentionDeliveries.runId))
          .where(and(
            eq(mentionDeliveries.issueId, issueId),
            eq(mentionDeliveries.status, "delivered"),
            inArray(heartbeatRuns.status, ACTIVE_RUN_STATUSES),
          )),
      ]);
      return new Set([...bound, ...held, ...unbound].map((row) => row.agentId));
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
    async markDelivered(ids: string[], runId: string | null): Promise<void> {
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
    async isWakeHeld(agentId: string, deliveryId: string): Promise<boolean> {
      const [held] = await db
        .select({ id: agentWakeupRequests.id })
        .from(agentWakeupRequests)
        .where(and(
          eq(agentWakeupRequests.agentId, agentId),
          eq(agentWakeupRequests.status, HELD_WAKE_STATUS),
          sql`${agentWakeupRequests.payload} -> 'mentionDeliveryIds' ? ${deliveryId}`,
        ))
        .limit(1);
      return Boolean(held);
    },
    async findDeliveryByRun(runId: string) {
      const select = { companyId: mentionDeliveries.companyId, issueId: mentionDeliveries.issueId, agentId: mentionDeliveries.agentId };
      const [direct] = await db.select(select).from(mentionDeliveries).where(eq(mentionDeliveries.runId, runId)).limit(1);
      if (direct) return direct;
      // A held wake started later as its own run; the run carries the delivery ids.
      const [run] = await db
        .select({ agentId: heartbeatRuns.agentId, contextSnapshot: heartbeatRuns.contextSnapshot })
        .from(heartbeatRuns)
        .where(eq(heartbeatRuns.id, runId))
        .limit(1);
      const ids = readDeliveryIds(run?.contextSnapshot).filter((id) => UUID.test(id));
      if (!run || ids.length === 0) return null;
      const linked = await db
        .update(mentionDeliveries)
        .set({ runId })
        .where(and(inArray(mentionDeliveries.id, ids), eq(mentionDeliveries.agentId, run.agentId)))
        .returning(select);
      return linked[0] ?? null;
    },
  };
}
