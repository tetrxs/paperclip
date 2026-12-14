import { findMentionedAgentIds } from "../domain/parse.js";
import { countAgentExchanges, DEFAULT_LIMITS, planWakes, type WakeLimits } from "../domain/policy.js";
import {
  buildLoopEscalationPrompt,
  buildLoopNotice,
  buildMentionPrompt,
  buildNotDeliveredNotice,
  MENTION_NOTICE_MARKER,
} from "../domain/prompt.js";
import type { MentionAgent, MentionIssue, MentionWakePorts, NewMentionDelivery } from "./ports.js";

export interface CommentCreatedEvent {
  companyId: string | null | undefined;
  issueId: string | null | undefined;
  commentId: string | null | undefined;
  actorType?: string | null;
  actorId?: string | null;
}

export interface RunEndedEvent {
  runId: string | null | undefined;
}

const CLOSED = new Set(["done", "cancelled"]);
const describeError = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Mention wakes: every agent a new comment mentions gets the mention, unless
 * Paperclip wakes it anyway (the assignee). Nothing is dropped: a mention that
 * arrives while the agent still answers an earlier one on the same issue is
 * stored and delivered, bundled, when that run ends; one that reaches nobody
 * leaves a visible notice. Agents that keep waking each other without
 * progress are stopped by counting their exchanges, and the assignee's
 * manager is asked to decide.
 */
export function createMentionWake(ports: MentionWakePorts, limits: WakeLimits = DEFAULT_LIMITS) {
  const agentName = (agents: MentionAgent[], id: string | null) =>
    (id ? agents.find((agent) => agent.id === id)?.name : null) ?? null;

  async function notice(issueId: string, body: string) {
    await ports.writeNotice({ issueId, body }).catch((error: unknown) => {
      ports.log("warn", "mention notice not written", { issueId, detail: describeError(error) });
    });
  }

  /** Wakes the agent once with every mention still waiting for it on the issue. */
  async function deliverDeferred(issue: MentionIssue, agents: MentionAgent[], agentId: string, authorAgentId: string | null) {
    const deferred = await ports.listDeferred(issue.id, agentId);
    if (deferred.length === 0) return;
    const ids = deferred.map((row) => row.id);
    const comments = [];
    for (const row of deferred) {
      const comment = row.commentId ? await ports.readComment(row.commentId) : null;
      if (!comment) continue;
      comments.push({
        authorName: agentName(agents, comment.authorAgentId) ?? (comment.authorUserId ? "A board user" : "Someone"),
        body: comment.body,
      });
    }
    if (comments.length === 0) {
      await ports.markFailed(ids, "comment no longer exists");
      return;
    }
    try {
      const runId = await ports.wakeAgent({
        agentId,
        companyId: issue.companyId,
        issueId: CLOSED.has(issue.status) ? null : issue.id,
        authorAgentId,
        deliveryIds: ids,
        prompt: buildMentionPrompt({ issueId: issue.id, identifier: issue.identifier, title: issue.title, comments }),
      });
      await ports.markDelivered(ids, runId);
      ports.log("info", "mention wake delivered", { issueId: issue.id, agentId, runId, held: runId === null, mentions: ids.length });
    } catch (error) {
      const detail = describeError(error);
      await ports.markFailed(ids, detail);
      ports.log("warn", "mention wake not delivered", { issueId: issue.id, agentId, detail });
      await notice(issue.id, buildNotDeliveredNotice(agentName(agents, agentId) ?? "the agent", "failed", detail));
    }
  }

  async function escalateLoop(issue: MentionIssue, agents: MentionAgent[], exchanges: number, fallbackAgentId: string) {
    const assignee = agents.find((agent) => agent.id === issue.assigneeAgentId);
    const manager = assignee?.reportsTo ? agents.find((agent) => agent.id === assignee.reportsTo) : undefined;
    const base = {
      companyId: issue.companyId, issueId: issue.id, commentId: null, authorAgentId: null, authorUserId: null,
      reason: "loop_escalation", issueStatus: issue.status,
    };
    await notice(issue.id, buildLoopNotice(exchanges, manager?.name ?? null));
    if (!manager || manager.status === "paused" || manager.status === "terminated") {
      await ports.recordDeliveries([{ ...base, agentId: fallbackAgentId, status: "skipped" }]);
      return;
    }
    const [id] = await ports.recordDeliveries([{ ...base, agentId: manager.id, status: "deferred" }]);
    try {
      const runId = await ports.wakeAgent({
        agentId: manager.id,
        companyId: issue.companyId,
        issueId: CLOSED.has(issue.status) ? null : issue.id,
        authorAgentId: null,
        deliveryIds: [id],
        prompt: buildLoopEscalationPrompt({ issueId: issue.id, identifier: issue.identifier, title: issue.title, exchanges }),
      });
      await ports.markDelivered([id], runId);
      ports.log("info", "mention loop escalated to manager", { issueId: issue.id, agentId: manager.id, runId });
    } catch (error) {
      await ports.markFailed([id], describeError(error));
      ports.log("warn", "mention loop escalation not delivered", { issueId: issue.id, agentId: manager.id, detail: describeError(error) });
    }
  }

  async function onCommentCreated(event: CommentCreatedEvent): Promise<void> {
    const { companyId, issueId, commentId } = event;
    if (!companyId || !issueId || !commentId) return;

    const comment = await ports.readComment(commentId);
    if (!comment || comment.issueId !== issueId || !comment.body || comment.body.includes(MENTION_NOTICE_MARKER)) return;

    const agents = await ports.listAgents(companyId);
    const mentioned = findMentionedAgentIds(comment.body, agents);
    if (mentioned.length === 0) return;

    const issue = await ports.readIssue(issueId);
    if (!issue || issue.companyId !== companyId) return;

    const authorAgentId = comment.authorAgentId
      ?? (event.actorType === "agent" && event.actorId ? event.actorId : null);
    const { exchanges, escalated } = countAgentExchanges(await ports.listExchangeRows(issueId), issue.status);
    const decisions = planWakes({
      mentioned,
      authorAgentId,
      assigneeAgentId: issue.assigneeAgentId,
      agentStatus: Object.fromEntries(agents.map((agent) => [agent.id, agent.status])),
      busyAgentIds: await ports.listBusyAgents(issueId),
      agentExchanges: exchanges,
      limits,
    });

    const row = (agentId: string, status: NewMentionDelivery["status"], reason: string): NewMentionDelivery => ({
      companyId, issueId, agentId, commentId, authorAgentId, authorUserId: comment.authorUserId,
      status, reason, issueStatus: issue.status,
    });
    let loopStopped = false;
    for (const decision of decisions) {
      const name = agentName(agents, decision.agentId) ?? "the agent";
      if (decision.reason === "self" || decision.reason === "assignee_woken_by_paperclip") continue;
      if (decision.wake) {
        const denial = await ports.mentionDenied({ companyId, issueId, authorAgentId, targetAgentId: decision.agentId });
        if (denial) {
          await ports.recordDeliveries([row(decision.agentId, "denied", denial)]);
          ports.log("info", "mention wake denied by agent interaction settings", { issueId, agentId: decision.agentId, denial });
          await notice(issueId, buildNotDeliveredNotice(name, "denied", denial));
          continue;
        }
        await ports.recordDeliveries([row(decision.agentId, "deferred", "mentioned")]);
        await deliverDeferred(issue, agents, decision.agentId, authorAgentId);
      } else if (decision.reason === "deferred") {
        await ports.recordDeliveries([row(decision.agentId, "deferred", "deferred")]);
        ports.log("info", "mention deferred until the agent's current mention run ends", { issueId, agentId: decision.agentId });
      } else if (decision.reason === "loop_limit") {
        await ports.recordDeliveries([row(decision.agentId, "skipped", "loop_limit")]);
        ports.log("info", "mention not delivered: agent exchange limit", { issueId, agentId: decision.agentId, exchanges });
        loopStopped = true;
      } else {
        await ports.recordDeliveries([row(decision.agentId, "skipped", decision.reason)]);
        ports.log("info", "mention not delivered", { issueId, agentId: decision.agentId, reason: decision.reason });
        await notice(issueId, buildNotDeliveredNotice(name, decision.reason));
      }
    }
    if (loopStopped && !escalated) await escalateLoop(issue, agents, exchanges, mentioned[0]);
  }

  /** When an agent's mention run ends, the mentions that arrived meanwhile reach it in one run. */
  async function onRunEnded(event: RunEndedEvent): Promise<void> {
    if (!event.runId) return;
    const delivery = await ports.findDeliveryByRun(event.runId);
    if (!delivery) return;
    if ((await ports.listBusyAgents(delivery.issueId)).has(delivery.agentId)) return;
    const issue = await ports.readIssue(delivery.issueId);
    if (!issue) return;
    const agents = await ports.listAgents(issue.companyId);
    await deliverDeferred(issue, agents, delivery.agentId, null);
  }

  return { onCommentCreated, onRunEnded };
}
