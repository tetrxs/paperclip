import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { agentWakeupRequests, heartbeatRuns, issues, type Db } from "@paperclipai/db";
import { getConversationOwnershipBlocker } from "../conversation-continuation.js";
import { parseObject } from "../../adapters/utils.js";
import type { WakeupOptions } from "./run-preparation.js";

/**
 * A legacy run that hands its own task to the next owner (for example an
 * execution-stage reviewer approving her stage) is cancelled by the
 * reassignment. Its environment lease is released moments later by the
 * executor's cleanup. The next owner's wake is admitted in between, sees the
 * not-yet-released lease (`execution_owner_active`) and is saved as a skipped
 * execution wait. A skipped wait is only surfaced for a manual Retry, so the
 * accepted handoff intent was silently lost (work-intent outbox invariant 4).
 *
 * After the handed-off run's cleanup has released its ownership, re-admit that
 * one wake through normal admission. Nothing is bypassed: the wake runs every
 * gate again and may be refused again for another reason.
 */

const LIVE_RUN_STATUSES = ["queued", "running", "claimed", "scheduled_retry"] as const;
const CLOSED_ISSUE_STATUSES = new Set(["done", "cancelled"]);
const REWAKE_CLAIM_KEY = "handoffOwnerRewake";

type HandoffWakeup = (agentId: string, opts: WakeupOptions) => Promise<unknown>;

const WAKE_SOURCES = new Set<NonNullable<WakeupOptions["source"]>>(["timer", "assignment", "on_demand", "automation"]);
const WAKE_TRIGGERS = new Set<NonNullable<WakeupOptions["triggerDetail"]>>(["manual", "ping", "callback", "system"]);
const WAKE_ACTORS = new Set<NonNullable<WakeupOptions["requestedByActorType"]>>(["user", "agent", "system"]);

function pick<T extends string>(allowed: Set<T>, ...values: unknown[]): T | undefined {
  for (const value of values) if (typeof value === "string" && allowed.has(value as T)) return value as T;
  return undefined;
}

function readUuid(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
    ? value.toLowerCase()
    : null;
}

function readString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value : null;
}

export async function rewakeNextOwnerAfterHandoffCleanup(
  db: Db,
  runId: string,
  wakeup: HandoffWakeup,
): Promise<boolean> {
  const [run] = await db.select({
    id: heartbeatRuns.id,
    companyId: heartbeatRuns.companyId,
    agentId: heartbeatRuns.agentId,
    status: heartbeatRuns.status,
    runtimeMode: heartbeatRuns.runtimeMode,
    errorCode: heartbeatRuns.errorCode,
    contextSnapshot: heartbeatRuns.contextSnapshot,
  }).from(heartbeatRuns).where(eq(heartbeatRuns.id, runId)).limit(1);
  // Only a legacy run stopped by its own task's reassignment leaves this gap.
  if (!run || run.runtimeMode !== "legacy" || run.status !== "cancelled" || run.errorCode !== "issue_reassigned") {
    return false;
  }
  const issueId = readUuid(parseObject(run.contextSnapshot).issueId);
  if (!issueId) return false;

  // The same ownership test normal admission applies: an unreleased lease or a
  // still-running provider process keeps the next owner waiting.
  if (await getConversationOwnershipBlocker(db, run.companyId, issueId)) return false;

  const [issue] = await db.select({
    status: issues.status,
    assigneeAgentId: issues.assigneeAgentId,
  }).from(issues).where(and(eq(issues.companyId, run.companyId), eq(issues.id, issueId))).limit(1);
  const nextOwnerId = issue?.assigneeAgentId ?? null;
  if (!issue || !nextOwnerId || nextOwnerId === run.agentId || CLOSED_ISSUE_STATUSES.has(issue.status)) return false;

  // The next owner is already working the task: nothing was lost.
  const [live] = await db.select({ id: heartbeatRuns.id }).from(heartbeatRuns).where(and(
    eq(heartbeatRuns.companyId, run.companyId),
    eq(heartbeatRuns.agentId, nextOwnerId),
    inArray(heartbeatRuns.status, [...LIVE_RUN_STATUSES]),
    sql`${heartbeatRuns.contextSnapshot}->>'issueId' = ${issueId}`,
  )).limit(1);
  if (live) return false;

  // Only the wake this handoff produced, and only while it waits on a pure
  // ownership hold (a recovery action has its own repair path).
  const [wake] = await db.select().from(agentWakeupRequests).where(and(
    eq(agentWakeupRequests.companyId, run.companyId),
    eq(agentWakeupRequests.agentId, nextOwnerId),
    eq(agentWakeupRequests.status, "skipped"),
    eq(agentWakeupRequests.reason, "execution_reconciliation_required"),
    sql`${agentWakeupRequests.payload}->>'issueId' = ${issueId}`,
    sql`lower(${agentWakeupRequests.payload}->>'interruptedRunId') = ${run.id.toLowerCase()}`,
    sql`${agentWakeupRequests.payload}->'executionWait' is not null`,
    sql`${agentWakeupRequests.payload}->'executionWait'->>'recoveryActionId' is null`,
    sql`${agentWakeupRequests.payload}->${REWAKE_CLAIM_KEY} is null`,
  )).orderBy(desc(agentWakeupRequests.requestedAt)).limit(1);
  if (!wake) return false;

  // Claim the wait atomically so concurrent cleanup signals re-admit it once.
  const [claimed] = await db.update(agentWakeupRequests).set({
    payload: sql`${agentWakeupRequests.payload} || ${JSON.stringify({
      [REWAKE_CLAIM_KEY]: { handedOffRunId: run.id, claimedAt: new Date().toISOString() },
    })}::jsonb`,
    updatedAt: new Date(),
  }).where(and(
    eq(agentWakeupRequests.companyId, run.companyId),
    eq(agentWakeupRequests.id, wake.id),
    eq(agentWakeupRequests.status, "skipped"),
    sql`${agentWakeupRequests.payload}->${REWAKE_CLAIM_KEY} is null`,
  )).returning({ id: agentWakeupRequests.id });
  if (!claimed) return false;

  const payload = { ...parseObject(wake.payload) };
  const context = parseObject(payload._paperclipWakeContext);
  delete payload._paperclipWakeContext;
  delete payload.executionWait;
  delete payload[REWAKE_CLAIM_KEY];
  const contextSnapshot = Object.keys(context).length > 0 ? context : { issueId };

  await wakeup(nextOwnerId, {
    source: pick(WAKE_SOURCES, context.wakeSource, wake.source) ?? "assignment",
    triggerDetail: pick(WAKE_TRIGGERS, context.wakeTriggerDetail, wake.triggerDetail) ?? "system",
    reason: readString(context.wakeReason) ?? "issue_assigned",
    payload: { ...payload, issueId },
    contextSnapshot,
    requestedByActorType: pick(WAKE_ACTORS, wake.requestedByActorType) ?? "system",
    requestedByActorId: wake.requestedByActorId ?? null,
    idempotencyKey: `handoff-owner-rewake:${wake.id}`,
  });

  const [started] = await db.select({ id: heartbeatRuns.id }).from(heartbeatRuns).where(and(
    eq(heartbeatRuns.companyId, run.companyId),
    eq(heartbeatRuns.agentId, nextOwnerId),
    sql`${heartbeatRuns.contextSnapshot}->>'issueId' = ${issueId}`,
    gte(heartbeatRuns.createdAt, wake.requestedAt),
  )).limit(1);
  return Boolean(started);
}
