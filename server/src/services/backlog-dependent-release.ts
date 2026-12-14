import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { issueRelations, issues, type Db } from "@paperclipai/db";
import { HttpError } from "../errors.js";
import { logger } from "../middleware/logger.js";
import { logActivity } from "./activity-log.js";
import { issueService, listIssueDependencyReadinessMap } from "./issues.js";

/**
 * A backlog task that waits on blockers and already has an agent is waiting,
 * not parked. When its last blocker is done it moves to `todo`, so the
 * blockers-resolved wake that follows reaches it. Call this before
 * `listWakeableBlockedDependents` for a blocker that just became done.
 *
 * A backlog task without an agent, or without blockers, stays parked: nobody
 * is set to act, or nobody said it waits on anything.
 */
export async function releaseReadyBacklogDependents(db: Db, blockerIssueId: string): Promise<string[]> {
  const [blocker] = await db.select({ companyId: issues.companyId }).from(issues)
    .where(eq(issues.id, blockerIssueId)).limit(1);
  if (!blocker) return [];
  const candidates = await db.select({ id: issues.id, statusVersion: issues.statusVersion })
    .from(issueRelations)
    .innerJoin(issues, eq(issueRelations.relatedIssueId, issues.id))
    .where(and(
      eq(issueRelations.companyId, blocker.companyId),
      eq(issueRelations.type, "blocks"),
      eq(issueRelations.issueId, blockerIssueId),
      eq(issues.status, "backlog"),
      isNotNull(issues.assigneeAgentId),
      isNull(issues.conversationAgentId),
    ));
  if (candidates.length === 0) return [];

  const readiness = await listIssueDependencyReadinessMap(db, blocker.companyId, candidates.map((c) => c.id));
  const svc = issueService(db);
  const released: string[] = [];
  for (const candidate of candidates) {
    const ready = readiness.get(candidate.id);
    if (!ready?.isDependencyReady || ready.blockerIssueIds.length === 0) continue;
    try {
      // The guarded backlog-to-todo promotion: fails if someone changed the task meanwhile.
      await svc.update(candidate.id, { status: "todo", expectedStatusVersion: candidate.statusVersion });
    } catch (error) {
      if (error instanceof HttpError && (error.status === 409 || error.status === 422)) {
        logger.info({ issueId: candidate.id, blockerIssueId, err: error.message }, "backlog dependent not released");
        continue;
      }
      throw error;
    }
    await logActivity(db, {
      companyId: blocker.companyId,
      actorType: "system",
      actorId: "dependency-release",
      action: "issue.updated",
      entityType: "issue",
      entityId: candidate.id,
      details: {
        status: "todo",
        previousStatus: "backlog",
        reason: "blockers_done",
        resolvedBlockerIssueId: blockerIssueId,
        blockerIssueIds: ready.blockerIssueIds,
        _previous: { status: "backlog" },
      },
    });
    released.push(candidate.id);
  }
  return released;
}
