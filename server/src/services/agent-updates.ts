import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { activityLog, agents, inboxDismissals, issues } from "@paperclipai/db";

export type AgentUpdateKind = "result" | "problem";

export interface AgentUpdate {
  /** Inbox dismissal key: one per task, so a new report brings it back. */
  key: string;
  /** Id of the latest report; dismissing with it hides only what was seen. */
  fingerprint: string;
  issueId: string;
  identifier: string | null;
  title: string;
  issueStatus: string;
  kind: AgentUpdateKind;
  excerpt: string;
  agentId: string | null;
  agentName: string | null;
  createdAt: string;
  /** Results and problems reported on this task in the window. */
  count: number;
}

const UPDATE_KINDS: AgentUpdateKind[] = ["result", "problem"];
const DEFAULT_WINDOW_DAYS = 7;
const DEFAULT_LIMIT = 20;
const SCAN_LIMIT = 500;
const CLOSED_STATUSES = new Set(["done", "cancelled"]);

export function agentUpdateKey(issueId: string) {
  return `update:${issueId}`;
}

/**
 * Results and problems agents reported with a G2 messageKind. They inform,
 * they do not ask for a decision, so the inbox lists them apart and does not
 * count them in its badge.
 */
export function agentUpdatesService(db: Db) {
  return {
    list: async (
      companyId: string,
      userId: string,
      options: { now?: Date; windowDays?: number; limit?: number } = {},
    ): Promise<AgentUpdate[]> => {
      const now = options.now ?? new Date();
      const since = new Date(now.getTime() - (options.windowDays ?? DEFAULT_WINDOW_DAYS) * 86_400_000);
      const rows = await db
        .select({
          id: activityLog.id,
          issueId: activityLog.entityId,
          agentId: activityLog.agentId,
          details: activityLog.details,
          createdAt: activityLog.createdAt,
        })
        .from(activityLog)
        .where(and(
          eq(activityLog.companyId, companyId),
          eq(activityLog.action, "issue.comment_added"),
          eq(activityLog.entityType, "issue"),
          gte(activityLog.createdAt, since),
          lte(activityLog.createdAt, now),
          sql`${activityLog.details} ->> 'messageKind' in ('result', 'problem')`,
        ))
        .orderBy(desc(activityLog.createdAt))
        .limit(SCAN_LIMIT);
      if (rows.length === 0) return [];

      const latest = new Map<string, (typeof rows)[number]>();
      const counts = new Map<string, number>();
      for (const row of rows) {
        counts.set(row.issueId, (counts.get(row.issueId) ?? 0) + 1);
        if (!latest.has(row.issueId)) latest.set(row.issueId, row);
      }

      const issueIds = [...latest.keys()];
      const [issueRows, dismissalRows] = await Promise.all([
        db
          .select({ id: issues.id, identifier: issues.identifier, title: issues.title, status: issues.status, hiddenAt: issues.hiddenAt })
          .from(issues)
          .where(and(eq(issues.companyId, companyId), inArray(issues.id, issueIds))),
        db
          .select()
          .from(inboxDismissals)
          .where(and(
            eq(inboxDismissals.companyId, companyId),
            eq(inboxDismissals.userId, userId),
            inArray(inboxDismissals.itemKey, issueIds.map(agentUpdateKey)),
          )),
      ]);
      const issueById = new Map(issueRows.map((row) => [row.id, row]));
      const dismissalByKey = new Map(dismissalRows.map((row) => [row.itemKey, row]));

      const agentIds = [...new Set([...latest.values()].map((row) => row.agentId).filter((id): id is string => Boolean(id)))];
      const agentRows = agentIds.length
        ? await db.select({ id: agents.id, name: agents.name }).from(agents).where(and(eq(agents.companyId, companyId), inArray(agents.id, agentIds)))
        : [];
      const agentNameById = new Map(agentRows.map((row) => [row.id, row.name]));

      const updates: AgentUpdate[] = [];
      for (const [issueId, row] of latest) {
        const issue = issueById.get(issueId);
        if (!issue || issue.hiddenAt) continue;
        const details = (row.details ?? {}) as Record<string, unknown>;
        const kind = details.messageKind as AgentUpdateKind;
        if (!UPDATE_KINDS.includes(kind)) continue;
        // A problem on a finished task is no longer anybody's business.
        if (kind === "problem" && CLOSED_STATUSES.has(issue.status)) continue;

        const key = agentUpdateKey(issueId);
        const dismissal = dismissalByKey.get(key);
        if (dismissal) {
          const snoozed = dismissal.kind === "snooze" && dismissal.snoozedUntil && dismissal.snoozedUntil > now;
          const seen = dismissal.fingerprint
            ? dismissal.fingerprint === row.id
            : dismissal.dismissedAt >= row.createdAt;
          if (snoozed || (dismissal.kind === "dismiss" && seen)) continue;
        }

        updates.push({
          key,
          fingerprint: row.id,
          issueId,
          identifier: issue.identifier,
          title: issue.title,
          issueStatus: issue.status,
          kind,
          excerpt: typeof details.bodySnippet === "string" ? details.bodySnippet : "",
          agentId: row.agentId,
          agentName: row.agentId ? agentNameById.get(row.agentId) ?? null : null,
          createdAt: row.createdAt.toISOString(),
          count: counts.get(issueId) ?? 1,
        });
      }
      return updates.slice(0, options.limit ?? DEFAULT_LIMIT);
    },
  };
}
