import { findMentionedAgentIds } from "../domain/parse.js";
import { DEFAULT_LIMITS, planWakes, type WakeLimits } from "../domain/policy.js";
import { buildIssueLimitNotice, buildMentionPrompt, MENTION_NOTICE_MARKER } from "../domain/prompt.js";
import { MentionWakeHistory } from "./history.js";
import type { MentionWakePorts } from "./ports.js";

export interface CommentCreatedEvent {
  companyId: string | null | undefined;
  issueId: string | null | undefined;
  commentId: string | null | undefined;
  actorType?: string | null;
  actorId?: string | null;
}

/**
 * Wakes every agent a new comment mentions that Paperclip does not wake
 * anyway (the assignee is woken by every comment). Each mentioned agent gets
 * its own run with a prompt that points at the issue; it answers there.
 */
export function createHandleCommentCreated(ports: MentionWakePorts, limits: WakeLimits = DEFAULT_LIMITS) {
  const history = new MentionWakeHistory();

  return async function handleCommentCreated(event: CommentCreatedEvent): Promise<void> {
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
    const authorName = agents.find((agent) => agent.id === authorAgentId)?.name
      ?? (comment.authorUserId ? "A board user" : "Someone");
    const now = ports.now();

    const decisions = planWakes({
      mentioned,
      authorAgentId,
      assigneeAgentId: issue.assigneeAgentId,
      agentStatus: Object.fromEntries(agents.map((agent) => [agent.id, agent.status])),
      now,
      recent: history.snapshot(issueId, now),
      limits,
    });

    for (const decision of decisions) {
      if (decision.wake) {
        const denial = await ports.mentionDenied({ companyId, issueId, authorAgentId, targetAgentId: decision.agentId });
        if (denial) {
          ports.log("info", "mention wake denied by agent interaction settings", { issueId, agentId: decision.agentId, denial });
          continue;
        }
        try {
          const runId = await ports.wakeAgent({
            agentId: decision.agentId,
            companyId,
            authorAgentId,
            prompt: buildMentionPrompt({
              issueId,
              identifier: issue.identifier,
              title: issue.title,
              authorName,
              body: comment.body,
            }),
          });
          history.recordWake(issueId, decision.agentId, now);
          ports.log("info", "mention wake delivered", { issueId, agentId: decision.agentId, runId });
        } catch (error) {
          ports.log("warn", "mention wake not delivered", { issueId, agentId: decision.agentId, detail: error instanceof Error ? error.message : String(error) });
        }
      } else if (decision.reason === "issue_limit" && history.claimLimitNotice(issueId, now)) {
        await ports.writeNotice({ issueId, body: buildIssueLimitNotice(limits.perIssuePerHour) }).catch((error: unknown) => {
          ports.log("warn", "mention limit notice not written", { issueId, detail: error instanceof Error ? error.message : String(error) });
        });
      }
    }
  };
}
