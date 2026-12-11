import { and, eq } from "drizzle-orm";
import {
  agents,
  approvals,
  chatEndpoints,
  chatExternalPrincipals,
  chatIdentityLinks,
  companies,
  heartbeatRuns,
  issues,
  toolConnections,
  userNotificationPreferences,
  type Db,
} from "@paperclipai/db";
import { secretService } from "../../../services/secrets.js";
import type { NotifyEvent } from "../domain/classify.js";
import type { DeliveryTarget, NotifyPreferences } from "../application/ports.js";

export const ALL_ON: NotifyPreferences = { approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true };

function fromRow(row: typeof userNotificationPreferences.$inferSelect | undefined): NotifyPreferences {
  if (!row) return { ...ALL_ON };
  return { approval_needed: row.approvalNeeded, issue_blocked: row.issueBlocked, issue_done: row.issueDone, run_failed: row.runFailed };
}

/** The notifier's reads and the preference writes, against Paperclip's tables. */
export function createBoardNotifyStore(db: Db) {
  async function readPreferences(companyId: string, userId: string): Promise<NotifyPreferences> {
    const [row] = await db.select().from(userNotificationPreferences)
      .where(and(eq(userNotificationPreferences.companyId, companyId), eq(userNotificationPreferences.userId, userId)));
    return fromRow(row);
  }

  async function writePreferences(companyId: string, userId: string, patch: Partial<NotifyPreferences>): Promise<NotifyPreferences> {
    const next = { ...(await readPreferences(companyId, userId)), ...patch };
    const values = {
      approvalNeeded: next.approval_needed,
      issueBlocked: next.issue_blocked,
      issueDone: next.issue_done,
      runFailed: next.run_failed,
      updatedAt: new Date(),
    };
    await db.insert(userNotificationPreferences).values({ companyId, userId, ...values })
      .onConflictDoUpdate({ target: [userNotificationPreferences.companyId, userNotificationPreferences.userId], set: values });
    return next;
  }

  async function defaultRecipient(companyId: string): Promise<string | null> {
    const [row] = await db.select({ userId: companies.defaultResponsibleUserId }).from(companies).where(eq(companies.id, companyId));
    return row?.userId ?? null;
  }

  /** The person's Discord account, linked to an active Discord bot of the company. */
  async function resolveTarget(companyId: string, userId: string): Promise<(DeliveryTarget & { handle: string | null }) | null> {
    const [row] = await db
      .select({ endpointId: chatEndpoints.id, externalUserId: chatExternalPrincipals.externalId, handle: chatExternalPrincipals.handle })
      .from(chatIdentityLinks)
      .innerJoin(chatExternalPrincipals, eq(chatExternalPrincipals.id, chatIdentityLinks.principalId))
      .innerJoin(chatEndpoints, eq(chatEndpoints.id, chatIdentityLinks.endpointId))
      .where(and(
        eq(chatIdentityLinks.companyId, companyId),
        eq(chatIdentityLinks.paperclipUserId, userId),
        eq(chatIdentityLinks.status, "linked"),
        eq(chatExternalPrincipals.companyId, companyId),
        eq(chatExternalPrincipals.provider, "discord"),
        eq(chatEndpoints.companyId, companyId),
        eq(chatEndpoints.provider, "discord"),
        eq(chatEndpoints.status, "active"),
      ))
      .limit(1);
    return row ? { channel: "discord_dm", endpointId: row.endpointId, externalUserId: row.externalUserId, handle: row.handle } : null;
  }

  async function botToken(endpointId: string): Promise<string> {
    const [row] = await db
      .select({ companyId: chatEndpoints.companyId, connectionId: chatEndpoints.connectionId, refs: toolConnections.credentialSecretRefs })
      .from(chatEndpoints)
      .innerJoin(toolConnections, and(eq(toolConnections.id, chatEndpoints.connectionId), eq(toolConnections.companyId, chatEndpoints.companyId)))
      .where(eq(chatEndpoints.id, endpointId));
    const ref = row?.refs.find((candidate) => candidate.configPath === "credentials.botToken");
    if (!row || !ref) throw new Error("Discord bot has no token");
    return secretService(db).resolveSecretValue(row.companyId, ref.secretId, ref.versionSelector ?? "latest", {
      consumerType: "tool_connection",
      consumerId: row.connectionId,
      configPath: ref.configPath,
      actorType: "system",
      actorId: null,
    });
  }

  async function readContext(event: NotifyEvent) {
    const issue = event.issueId
      ? (await db.select({ identifier: issues.identifier, title: issues.title, assigneeAgentId: issues.assigneeAgentId, issuePrefix: companies.issuePrefix })
        .from(issues).innerJoin(companies, eq(companies.id, issues.companyId))
        .where(and(eq(issues.id, event.issueId), eq(issues.companyId, event.companyId))))[0] ?? null
      : null;
    let agentId = issue?.assigneeAgentId ?? null;
    if (event.kind === "run_failed") {
      const [run] = await db.select({ agentId: heartbeatRuns.agentId }).from(heartbeatRuns)
        .where(and(eq(heartbeatRuns.id, event.entityId), eq(heartbeatRuns.companyId, event.companyId)));
      agentId = run?.agentId ?? agentId;
    }
    const [agent] = agentId ? await db.select({ name: agents.name }).from(agents).where(eq(agents.id, agentId)) : [];
    let approvalTitle: string | null = null;
    if (event.kind === "approval_needed") {
      const [approval] = await db.select({ payload: approvals.payload }).from(approvals)
        .where(and(eq(approvals.id, event.entityId), eq(approvals.companyId, event.companyId)));
      const title = (approval?.payload as Record<string, unknown> | undefined)?.title;
      approvalTitle = typeof title === "string" && title.trim() ? title.trim().slice(0, 160) : null;
    }
    return {
      issue: issue ? { identifier: issue.identifier, title: issue.title, issuePrefix: issue.issuePrefix } : null,
      approvalTitle,
      agentName: agent?.name ?? null,
    };
  }

  return { readPreferences, writePreferences, defaultRecipient, resolveTarget, botToken, readContext };
}
