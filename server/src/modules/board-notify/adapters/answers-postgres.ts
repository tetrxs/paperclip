import { and, eq, gte } from "drizzle-orm";
import { boardNotifyMessages, issues as issueTable, issueThreadInteractions, type Db } from "@paperclipai/db";
import { logActivity } from "../../../services/activity-log.js";
import { evaluateIssueThreadInteractionResolverAudience } from "../../../services/issue-thread-interaction-resolution.js";
import { issueThreadInteractionService } from "../../../services/issue-thread-interactions.js";
import { issueService } from "../../../services/issues.js";
import type { AnswerPorts, OpenQuestion } from "../application/answers.js";
import type { SentRecord } from "../application/ports.js";
import type { NotifyEvent } from "../domain/classify.js";

type Wakeup = (agentId: string, options: Record<string, unknown>) => Promise<unknown>;

export interface AnswerStoreDeps {
  wakeup: Wakeup;
  /** Hands an answered question to its agent right away; the durable outbox retries. */
  deliverQuestionResponse(interactionId: string): Promise<unknown>;
  log: AnswerPorts["log"];
}

/** The notifier's sent messages, kept so an answer can find its task. */
export function createSentMessageStore(db: Db) {
  async function recordSent(record: SentRecord): Promise<void> {
    await db.insert(boardNotifyMessages).values(record).onConflictDoNothing();
  }

  async function findSent(endpointId: string, providerMessageId: string): Promise<SentRecord | null> {
    const [row] = await db.select().from(boardNotifyMessages)
      .where(and(eq(boardNotifyMessages.endpointId, endpointId), eq(boardNotifyMessages.providerMessageId, providerMessageId)));
    if (!row) return null;
    return {
      companyId: row.companyId, endpointId: row.endpointId, recipientUserId: row.recipientUserId,
      providerChannelId: row.providerChannelId, providerMessageId: row.providerMessageId,
      kind: row.kind as SentRecord["kind"], issueId: row.issueId, interactionId: row.interactionId, optionIds: row.optionIds,
    };
  }

  /**
   * One message per matter: a question card is one matter, and so is a block
   * from the moment it began. Handovers and other news use the in-memory window.
   */
  async function alreadyDelivered(event: NotifyEvent, userId: string): Promise<boolean> {
    const mine = and(eq(boardNotifyMessages.companyId, event.companyId), eq(boardNotifyMessages.recipientUserId, userId));
    if (event.kind === "question_open") {
      const [row] = await db.select({ id: boardNotifyMessages.id }).from(boardNotifyMessages)
        .where(and(mine, eq(boardNotifyMessages.interactionId, event.entityId))).limit(1);
      return Boolean(row);
    }
    if (event.kind !== "action_needed" || event.matter !== "blocked" || !event.issueId) return false;
    const [issue] = await db.select({ since: issueTable.blockedTransitionAt }).from(issueTable)
      .where(and(eq(issueTable.id, event.issueId), eq(issueTable.companyId, event.companyId)));
    if (!issue?.since) return false;
    const [row] = await db.select({ id: boardNotifyMessages.id }).from(boardNotifyMessages).where(and(
      mine,
      eq(boardNotifyMessages.issueId, event.issueId),
      eq(boardNotifyMessages.kind, "action_needed"),
      gte(boardNotifyMessages.createdAt, issue.since),
    )).limit(1);
    return Boolean(row);
  }

  return { recordSent, findSent, alreadyDelivered };
}

/** The writes an answer makes, against Paperclip's tables and services. */
export function createAnswerStore(db: Db, deps: AnswerStoreDeps) {
  const issues = issueService(db);

  async function readQuestion(companyId: string, interactionId: string): Promise<OpenQuestion | null> {
    const [row] = await db.select().from(issueThreadInteractions)
      .where(and(eq(issueThreadInteractions.id, interactionId), eq(issueThreadInteractions.companyId, companyId)));
    if (!row) return null;
    return { id: row.id, issueId: row.issueId, status: row.status, kind: row.kind, payload: row.payload, audience: row };
  }

  function mayAnswer(question: OpenQuestion, userId: string): boolean {
    const audience = question.audience as Parameters<typeof evaluateIssueThreadInteractionResolverAudience>[0]["interaction"] | undefined;
    if (!audience) return false;
    return evaluateIssueThreadInteractionResolverAudience({ actor: { type: "user", userId }, interaction: audience }).allowed;
  }

  async function answer(record: SentRecord, question: OpenQuestion, choice: { questionId: string; optionId: string }, userId: string) {
    const issue = await issues.getById(question.issueId);
    if (!issue || issue.companyId !== record.companyId) throw new Error("Task not found");
    const answered = await issueThreadInteractionService(db).answerQuestions(
      issue, question.id, { answers: [{ questionId: choice.questionId, optionIds: [choice.optionId] }] }, { userId },
    );
    await logActivity(db, {
      companyId: issue.companyId, actorType: "user", actorId: userId,
      action: "issue.thread_interaction_answered", entityType: "issue", entityId: issue.id,
      details: {
        source: "board_notify_dm", endpointId: record.endpointId, interactionId: answered.id,
        interactionKind: answered.kind, interactionStatus: answered.status, resolutionActorKind: "user", answeredQuestionCount: 1,
      },
    });
    await deps.deliverQuestionResponse(answered.id).catch((error) => deps.log("warn", "question answer handed to the outbox", {
      interactionId: answered.id, detail: error instanceof Error ? error.message : String(error),
    }));
  }

  async function addReply(record: SentRecord, body: string, userId: string) {
    const issue = record.issueId ? await issues.getById(record.issueId) : null;
    if (!issue || issue.companyId !== record.companyId) throw new Error("Task not found");
    const comment = await issues.addComment(issue.id, body, { userId });
    await logActivity(db, {
      companyId: issue.companyId, actorType: "user", actorId: userId,
      action: "issue.comment_added", entityType: "issue", entityId: issue.id,
      details: { identifier: issue.identifier, commentId: comment.id, bodySnippet: comment.body.slice(0, 120), source: "board_notify_dm" },
    });
    const current = (await issues.getById(issue.id).catch(() => null)) ?? issue;
    if (current.assigneeAgentId && current.status !== "done" && current.status !== "cancelled") {
      await deps.wakeup(current.assigneeAgentId, {
        source: "automation",
        triggerDetail: "system",
        reason: "issue_commented",
        payload: { issueId: issue.id, commentId: comment.id, mutation: "comment" },
        requestedByActorType: "user",
        requestedByActorId: userId,
        contextSnapshot: { issueId: issue.id, taskId: issue.id, sourceCommentId: comment.id, wakeReason: "issue_commented", source: "board_notify_dm" },
      }).catch((error) => deps.log("warn", "assignee not woken for a reply", {
        issueId: issue.id, detail: error instanceof Error ? error.message : String(error),
      }));
    }
    return { identifier: issue.identifier ?? null };
  }

  return { ...createSentMessageStore(db), readQuestion, mayAnswer, answer, addReply };
}
