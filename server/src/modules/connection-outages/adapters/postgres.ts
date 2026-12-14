import { and, eq, sql } from "drizzle-orm";
import { connectionIncidents, toolConnections, toolInvocations, type Db } from "@paperclipai/db";
import type { OutageRecord, OutageStore, SettledCall } from "../application/ports.js";

const FINISHED = new Set(["succeeded", "failed", "timed_out"]);

const outageFields = {
  id: connectionIncidents.id,
  companyId: connectionIncidents.companyId,
  connectionId: connectionIncidents.connectionId,
  connectionName: toolConnections.name,
  firstSeenAt: connectionIncidents.firstSeenAt,
  lastSeenAt: connectionIncidents.lastSeenAt,
  failureCount: connectionIncidents.failureCount,
  lastErrorCode: connectionIncidents.lastErrorCode,
  lastErrorMessage: connectionIncidents.lastErrorMessage,
  notifiedAt: connectionIncidents.notifiedAt,
};

export function createPostgresOutageStore(db: Db): OutageStore {
  async function readCall(invocationId: string): Promise<SettledCall | null> {
    const [row] = await db.select({
      companyId: toolInvocations.companyId, connectionId: toolInvocations.connectionId, connectionName: toolConnections.name,
      status: toolInvocations.status, errorCode: toolInvocations.errorCode, errorMessage: toolInvocations.errorMessage,
    }).from(toolInvocations).innerJoin(toolConnections, eq(toolConnections.id, toolInvocations.connectionId))
      .where(eq(toolInvocations.id, invocationId)).limit(1);
    if (!row?.connectionId || !FINISHED.has(row.status)) return null;
    return { ...row, connectionId: row.connectionId };
  }

  async function findOpen(connectionId: string): Promise<OutageRecord | null> {
    const [row] = await db.select(outageFields).from(connectionIncidents)
      .innerJoin(toolConnections, eq(toolConnections.id, connectionIncidents.connectionId))
      .where(and(eq(connectionIncidents.connectionId, connectionId), eq(connectionIncidents.status, "open"))).limit(1);
    return row ?? null;
  }

  async function open(call: SettledCall, at: Date): Promise<OutageRecord | null> {
    const [row] = await db.insert(connectionIncidents).values({
      companyId: call.companyId, connectionId: call.connectionId, status: "open", firstSeenAt: at, lastSeenAt: at,
      failureCount: 1, lastErrorCode: call.errorCode, lastErrorMessage: call.errorMessage,
    }).onConflictDoNothing().returning({ id: connectionIncidents.id });
    return row ? findOpen(call.connectionId) : null;
  }

  async function recordFailure(outageId: string, call: SettledCall, at: Date) {
    await db.update(connectionIncidents).set({
      lastSeenAt: at, failureCount: sql`${connectionIncidents.failureCount} + 1`,
      lastErrorCode: call.errorCode, lastErrorMessage: call.errorMessage,
    }).where(and(eq(connectionIncidents.id, outageId), eq(connectionIncidents.status, "open")));
  }

  async function close(outageId: string, at: Date) {
    await db.update(connectionIncidents).set({ status: "closed", closedAt: at })
      .where(and(eq(connectionIncidents.id, outageId), eq(connectionIncidents.status, "open")));
  }

  async function markNotified(outageId: string, at: Date) {
    const rows = await db.update(connectionIncidents).set({ notifiedAt: at })
      .where(and(eq(connectionIncidents.id, outageId), sql`${connectionIncidents.notifiedAt} is null`))
      .returning({ id: connectionIncidents.id });
    return rows.length > 0;
  }

  async function listOpen(companyId: string) {
    return db.select(outageFields).from(connectionIncidents)
      .innerJoin(toolConnections, eq(toolConnections.id, connectionIncidents.connectionId))
      .where(and(eq(connectionIncidents.companyId, companyId), eq(connectionIncidents.status, "open")))
      .orderBy(connectionIncidents.firstSeenAt);
  }

  return { readCall, findOpen, open, recordFailure, close, markNotified, listOpen };
}
