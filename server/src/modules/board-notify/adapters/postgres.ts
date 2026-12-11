import { and, eq } from "drizzle-orm";
import {
  agents,
  approvals,
  chatEndpoints,
  chatExternalPrincipals,
  chatIdentityLinks,
  companies,
  heartbeatRuns,
  issueComments,
  issues,
  issueThreadInteractions,
  toolConnections,
  userNotificationPreferences,
  type Db,
} from "@paperclipai/db";
import { secretService } from "../../../services/secrets.js";
import { buttonsForQuestion, type AnswerButton } from "../domain/answers.js";
import type { NotifyEvent } from "../domain/classify.js";
import type { DeliveryTarget, NotifyPreferences } from "../application/ports.js";

export const ALL_ON: NotifyPreferences = { approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true };

function fromRow(row: typeof userNotificationPreferences.$inferSelect | undefined): NotifyPreferences {
  if (!row) return { ...ALL_ON };
  return { approval_needed: row.approvalNeeded, issue_blocked: row.issueBlocked, issue_done: row.issueDone, run_failed: row.runFailed };
}

/** The first question of a question card, or the request of a confirmation, with its options. */
export function questionOf(payload: unknown): { prompt: string; options: string[] } | null {
  const record = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  if (!record) return null;
  const questions = Array.isArray(record.questions) ? record.questions : [];
  const first = questions[0] as Record<string, unknown> | undefined;
  if (first && typeof first.prompt === "string") {
    const options = (Array.isArray(first.options) ? first.options : [])
      .map((option) => (option && typeof option === "object" ? (option as Record<string, unknown>).label : null))
      .filter((label): label is string => typeof label === "string" && label.trim().length > 0);
    const more = questions.length > 1 ? `\n(+${questions.length - 1} more questions in the task)` : "";
    return { prompt: `${first.prompt}${more}`, options };
  }
  if (typeof record.prompt !== "string") return null;
  const label = (value: unknown, fallback: string) => (typeof value === "string" && value.trim() ? value.trim() : fallback);
  return { prompt: record.prompt, options: [label(record.acceptLabel, "Confirm"), label(record.rejectLabel, "Reject")] };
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
      approvalNeeded: next.approval_needed !== false,
      issueBlocked: next.issue_blocked !== false,
      issueDone: next.issue_done !== false,
      runFailed: next.run_failed !== false,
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

  async function nameOf(agentId: string) {
    const [agent] = await db.select({ name: agents.name }).from(agents).where(eq(agents.id, agentId));
    return agent?.name ?? null;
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
    let agentName = agentId ? await nameOf(agentId) : null;
    let approvalTitle: string | null = null;
    if (event.kind === "approval_needed") {
      const [approval] = await db.select({ payload: approvals.payload }).from(approvals)
        .where(and(eq(approvals.id, event.entityId), eq(approvals.companyId, event.companyId)));
      const title = (approval?.payload as Record<string, unknown> | undefined)?.title;
      approvalTitle = typeof title === "string" && title.trim() ? title.trim().slice(0, 160) : null;
    }
    let messageText: string | null = null;
    if (event.kind === "agent_message") {
      const [comment] = await db.select({ body: issueComments.body, authorAgentId: issueComments.authorAgentId }).from(issueComments)
        .where(and(eq(issueComments.id, event.entityId), eq(issueComments.companyId, event.companyId)));
      messageText = comment?.body ?? null;
      agentName = comment?.authorAgentId ? await nameOf(comment.authorAgentId) ?? agentName : agentName;
    }
    let question: { prompt: string; options: string[] } | null = null;
    let answers: AnswerButton[] = [];
    if (event.kind === "question_open") {
      const [interaction] = await db.select({ kind: issueThreadInteractions.kind, payload: issueThreadInteractions.payload }).from(issueThreadInteractions)
        .where(and(eq(issueThreadInteractions.id, event.entityId), eq(issueThreadInteractions.companyId, event.companyId)));
      question = questionOf(interaction?.payload);
      answers = interaction ? buttonsForQuestion(interaction) : [];
    }
    return {
      issue: issue ? { identifier: issue.identifier, title: issue.title, issuePrefix: issue.issuePrefix } : null,
      approvalTitle,
      agentName,
      messageText,
      question,
      answers,
    };
  }

  return { readPreferences, writePreferences, defaultRecipient, resolveTarget, botToken, readContext };
}
