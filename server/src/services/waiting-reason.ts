import { and, asc, desc, eq, inArray, isNull, notInArray, type SQL } from "drizzle-orm";
import {
  agents,
  approvals,
  heartbeatRuns,
  issueApprovals,
  issueRelations,
  issues,
  issueThreadInteractions,
  type Db,
} from "@paperclipai/db";
import type { IssueUnblockDescriptor, IssueWaitingReason } from "@paperclipai/shared";

/** Approvals that still wait for a human decision. */
const ACTIONABLE_APPROVAL_STATUSES = ["pending", "revision_requested"];
const CLOSED_ISSUE_STATUSES = ["done", "cancelled"];
const LIVE_RUN_STATUSES = ["running", "queued", "scheduled_retry"];

export interface WaitingFacts {
  issue: {
    id: string;
    status: string;
    assigneeAgentId: string | null;
    assigneeUserId: string | null;
    unblockDescriptor: IssueUnblockDescriptor | null;
    monitorNextCheckAt: Date | null;
    blockedTransitionAt: Date | null;
    updatedAt: Date;
  };
  approvals: Array<{ id: string; title: string | null; createdAt: Date }>;
  interactions: Array<{ id: string; createdAt: Date }>;
  /** Tasks that block this one and are not closed. */
  blockers: Array<{ id: string; identifier: string | null; status: string }>;
  /** Child tasks that are not closed, oldest first. */
  subtasks: Array<{ id: string; identifier: string | null; createdAt: Date }>;
  runs: Array<{ status: string; scheduledRetryAt: Date | null; createdAt: Date }>;
  /** The task's most recent finished run, if any. */
  lastRun?: { status: string; finishedAt: Date | null } | null;
  agent: { id: string; name: string; status: string; pauseReason: string | null; pausedAt: Date | null } | null;
  now: Date;
}

const iso = (value: Date | null | undefined) => (value ? value.toISOString() : null);

function descriptorOwner(descriptor: IssueUnblockDescriptor | null): "board" | "agent" | null {
  const owner = descriptor?.owner;
  if (!owner) return null;
  if (owner === "board" || (typeof owner === "object" && "userId" in owner)) return "board";
  return "agent";
}

/**
 * The one reason a task is waiting, most actionable first: a person must
 * decide (approval, question), another task must finish (blocker, subtask),
 * the agent cannot work (paused, budget), the wait ends by itself (retry),
 * the last run failed with no retry left, a check is scheduled, the task says it is blocked, it waits for review, nobody
 * owns it, or its run is queued. Null when it is closed, parked in the
 * backlog, running, or simply next in line for a free agent.
 */
export function resolveWaitingReason(facts: WaitingFacts): IssueWaitingReason | null {
  const { issue, agent, now } = facts;
  if (CLOSED_ISSUE_STATUSES.includes(issue.status) || issue.status === "backlog") return null;
  if (facts.runs.some((run) => run.status === "running")) return null;
  const base = { issueId: issue.id, since: null, until: null } as const;

  const approval = facts.approvals[0];
  if (approval) {
    return { ...base, kind: "approval", since: iso(approval.createdAt), approvalId: approval.id, approvalTitle: approval.title, owner: "board" };
  }
  const interaction = facts.interactions[0];
  if (interaction) return { ...base, kind: "question", since: iso(interaction.createdAt), interactionId: interaction.id, owner: "board" };
  const blocker = facts.blockers[0];
  if (blocker) return { ...base, kind: "blocker", relatedIssueId: blocker.id, relatedIssueIdentifier: blocker.identifier, owner: null };
  const subtask = facts.subtasks[0];
  if (subtask) {
    return { ...base, kind: "subtask", openSubtasks: facts.subtasks.length, relatedIssueId: subtask.id, relatedIssueIdentifier: subtask.identifier, owner: null };
  }
  if (agent && issue.assigneeAgentId === agent.id && agent.status === "paused") {
    return {
      ...base, kind: agent.pauseReason === "budget" ? "budget" : "agent_paused",
      since: iso(agent.pausedAt), agentId: agent.id, agentName: agent.name, owner: "board",
    };
  }
  const retry = facts.runs.find((run) => run.status === "scheduled_retry");
  if (retry) return { ...base, kind: "retry", since: iso(retry.createdAt), until: iso(retry.scheduledRetryAt), owner: null };
  // Retries are used up and nothing is queued: a person has to look.
  if (facts.lastRun?.status === "failed" && agent && issue.assigneeAgentId === agent.id && !facts.runs.length) {
    return { ...base, kind: "run_failed", since: iso(facts.lastRun.finishedAt), agentId: agent.id, agentName: agent.name, owner: "board" };
  }
  if (issue.monitorNextCheckAt && issue.monitorNextCheckAt > now) {
    return { ...base, kind: "monitor", until: iso(issue.monitorNextCheckAt), owner: null };
  }
  if (issue.status === "blocked") {
    return {
      ...base, kind: "blocked", since: iso(issue.blockedTransitionAt),
      action: issue.unblockDescriptor?.action ?? null, owner: descriptorOwner(issue.unblockDescriptor),
    };
  }
  if (issue.status === "in_review") return { ...base, kind: "review", since: iso(issue.updatedAt), owner: null };
  if (!issue.assigneeAgentId && !issue.assigneeUserId) return { ...base, kind: "unassigned", owner: "board" };
  const queued = facts.runs.find((run) => run.status === "queued");
  if (queued && agent) return { ...base, kind: "queued", since: iso(queued.createdAt), agentId: agent.id, agentName: agent.name, owner: null };
  return null;
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(key(row));
    if (list) list.push(row);
    else map.set(key(row), [row]);
  }
  return map;
}

/**
 * Waiting reasons for many tasks in a fixed number of queries. Callers must
 * pass ids the actor may read; tasks outside `companyId` are ignored and tasks
 * that are not waiting are omitted. Approvals only count when the caller passes
 * the actor's approval read condition.
 */
export async function listWaitingReasons(
  db: Db,
  companyId: string,
  issueIds: readonly string[],
  options: { approvalReadCondition?: SQL<boolean>; now?: Date } = {},
): Promise<IssueWaitingReason[]> {
  const ids = [...new Set(issueIds)];
  if (ids.length === 0) return [];
  const issueRows = await db
    .select({
      id: issues.id,
      status: issues.status,
      assigneeAgentId: issues.assigneeAgentId,
      assigneeUserId: issues.assigneeUserId,
      unblockDescriptor: issues.unblockDescriptor,
      monitorNextCheckAt: issues.monitorNextCheckAt,
      blockedTransitionAt: issues.blockedTransitionAt,
      updatedAt: issues.updatedAt,
    })
    .from(issues)
    .where(and(eq(issues.companyId, companyId), inArray(issues.id, ids)));
  const open = issueRows.filter((row) => !CLOSED_ISSUE_STATUSES.includes(row.status));
  if (open.length === 0) return [];
  const openIds = open.map((row) => row.id);
  const agentIds = [...new Set(open.map((row) => row.assigneeAgentId).filter((id): id is string => !!id))];

  const [approvalRows, interactionRows, blockerRows, subtaskRows, runRows, agentRows, lastRunRows] = await Promise.all([
    options.approvalReadCondition
      ? db
        .select({ issueId: issueApprovals.issueId, id: approvals.id, payload: approvals.payload, createdAt: approvals.createdAt })
        .from(issueApprovals)
        .innerJoin(approvals, eq(approvals.id, issueApprovals.approvalId))
        .where(and(
          eq(issueApprovals.companyId, companyId),
          inArray(issueApprovals.issueId, openIds),
          inArray(approvals.status, ACTIONABLE_APPROVAL_STATUSES),
          options.approvalReadCondition,
        ))
        .orderBy(asc(approvals.createdAt), asc(approvals.id))
      : Promise.resolve([]),
    db
      .select({ issueId: issueThreadInteractions.issueId, id: issueThreadInteractions.id, createdAt: issueThreadInteractions.createdAt })
      .from(issueThreadInteractions)
      .where(and(
        eq(issueThreadInteractions.companyId, companyId),
        inArray(issueThreadInteractions.issueId, openIds),
        eq(issueThreadInteractions.status, "pending"),
      ))
      .orderBy(asc(issueThreadInteractions.createdAt)),
    db
      .select({ issueId: issueRelations.relatedIssueId, id: issues.id, identifier: issues.identifier, status: issues.status })
      .from(issueRelations)
      .innerJoin(issues, eq(issues.id, issueRelations.issueId))
      .where(and(
        eq(issueRelations.companyId, companyId),
        eq(issueRelations.type, "blocks"),
        inArray(issueRelations.relatedIssueId, openIds),
        notInArray(issues.status, CLOSED_ISSUE_STATUSES),
      ))
      .orderBy(asc(issues.createdAt)),
    db
      .select({ issueId: issues.parentId, id: issues.id, identifier: issues.identifier, createdAt: issues.createdAt })
      .from(issues)
      .where(and(
        eq(issues.companyId, companyId),
        inArray(issues.parentId, openIds),
        notInArray(issues.status, CLOSED_ISSUE_STATUSES),
        isNull(issues.hiddenAt),
      ))
      .orderBy(asc(issues.createdAt), asc(issues.id)),
    db
      .select({
        issueId: heartbeatRuns.issueId,
        status: heartbeatRuns.status,
        scheduledRetryAt: heartbeatRuns.scheduledRetryAt,
        createdAt: heartbeatRuns.createdAt,
      })
      .from(heartbeatRuns)
      .where(and(
        eq(heartbeatRuns.companyId, companyId),
        inArray(heartbeatRuns.issueId, openIds),
        inArray(heartbeatRuns.status, LIVE_RUN_STATUSES),
      ))
      .orderBy(asc(heartbeatRuns.createdAt)),
    agentIds.length
      ? db
        .select({ id: agents.id, name: agents.name, status: agents.status, pauseReason: agents.pauseReason, pausedAt: agents.pausedAt })
        .from(agents)
        .where(and(eq(agents.companyId, companyId), inArray(agents.id, agentIds)))
      : Promise.resolve([]),
    db
      .selectDistinctOn([heartbeatRuns.issueId], {
        issueId: heartbeatRuns.issueId,
        status: heartbeatRuns.status,
        finishedAt: heartbeatRuns.finishedAt,
      })
      .from(heartbeatRuns)
      .where(and(
        eq(heartbeatRuns.companyId, companyId),
        inArray(heartbeatRuns.issueId, openIds),
        notInArray(heartbeatRuns.status, LIVE_RUN_STATUSES),
      ))
      .orderBy(heartbeatRuns.issueId, desc(heartbeatRuns.createdAt)),
  ]);

  const approvalsByIssue = groupBy(approvalRows, (row) => row.issueId);
  const interactionsByIssue = groupBy(interactionRows, (row) => row.issueId);
  const blockersByIssue = groupBy(blockerRows, (row) => row.issueId);
  const subtasksByIssue = groupBy(subtaskRows, (row) => row.issueId ?? "");
  const runsByIssue = groupBy(runRows, (row) => row.issueId ?? "");
  const agentsById = new Map(agentRows.map((row) => [row.id, row]));
  const lastRunByIssue = new Map(lastRunRows.map((row) => [row.issueId ?? "", row]));
  const now = options.now ?? new Date();

  const reasons: IssueWaitingReason[] = [];
  for (const issue of open) {
    const reason = resolveWaitingReason({
      issue,
      approvals: (approvalsByIssue.get(issue.id) ?? []).map((row) => ({
        id: row.id,
        title: typeof row.payload?.title === "string" ? row.payload.title : null,
        createdAt: row.createdAt,
      })),
      interactions: interactionsByIssue.get(issue.id) ?? [],
      blockers: blockersByIssue.get(issue.id) ?? [],
      subtasks: subtasksByIssue.get(issue.id) ?? [],
      runs: runsByIssue.get(issue.id) ?? [],
      lastRun: lastRunByIssue.get(issue.id) ?? null,
      agent: issue.assigneeAgentId ? agentsById.get(issue.assigneeAgentId) ?? null : null,
      now,
    });
    if (reason) reasons.push(reason);
  }
  return reasons;
}
