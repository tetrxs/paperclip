import type { PluginContext, PluginEvent } from "@paperclipai/plugin-sdk";
import type { WakeHistory } from "./history.js";
import { findMentionedAgentIds } from "./parse.js";
import { planWakes, type WakeLimits } from "./policy.js";
import { buildIssueLimitNotice, buildMentionPrompt, NOTICE_MARKER } from "./prompt.js";

export interface MentionWakeDeps {
  history: WakeHistory;
  limits: WakeLimits;
  now: () => number;
}

function readCommentId(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const details = record.details && typeof record.details === "object"
    ? record.details as Record<string, unknown>
    : {};
  const id = record.commentId ?? details.commentId;
  return typeof id === "string" && id ? id : null;
}

/**
 * Handles `issue.comment.created`: wakes every mentioned agent that Paperclip
 * itself does not wake, within the limits of the wake policy.
 */
export async function handleCommentCreated(
  ctx: PluginContext,
  event: PluginEvent,
  deps: MentionWakeDeps,
): Promise<void> {
  const companyId = event.companyId;
  const issueId = event.entityId;
  const commentId = readCommentId(event.payload);
  if (!companyId || !issueId || !commentId) return;

  const comments = await ctx.issues.listComments(issueId, companyId);
  const comment = comments.find((candidate) => candidate.id === commentId);
  if (!comment?.body || comment.body.includes(NOTICE_MARKER)) return;

  const agents = await ctx.agents.list({ companyId, limit: 500 });
  const mentioned = findMentionedAgentIds(comment.body, agents);
  if (mentioned.length === 0) return;

  const issue = await ctx.issues.get(issueId, companyId);
  if (!issue) return;

  const authorAgentId = comment.authorAgentId
    ?? (event.actorType === "agent" && event.actorId ? event.actorId : null);
  const authorName = agents.find((agent) => agent.id === authorAgentId)?.name
    ?? (comment.authorUserId ? "Ein Mensch" : "Jemand");
  const now = deps.now();

  const decisions = planWakes({
    mentioned,
    authorAgentId,
    assigneeAgentId: issue.assigneeAgentId ?? null,
    agentStatus: Object.fromEntries(agents.map((agent) => [agent.id, agent.status])),
    now,
    recent: deps.history.snapshot(issueId, now),
    limits: deps.limits,
  });

  for (const decision of decisions) {
    if (decision.wake) {
      try {
        const { runId } = await ctx.agents.invoke(decision.agentId, companyId, {
          reason: "mention",
          prompt: buildMentionPrompt({
            issueId,
            identifier: issue.identifier ?? null,
            title: issue.title,
            authorName,
            body: comment.body,
          }),
        });
        deps.history.recordWake(issueId, decision.agentId, now);
        ctx.logger.info("mention delivered", { issueId, agentId: decision.agentId, runId });
      } catch (error) {
        ctx.logger.warn("mention not delivered", { issueId, agentId: decision.agentId, error: String(error) });
      }
    } else if (decision.reason === "issue_limit" && deps.history.claimLimitNotice(issueId, now)) {
      await ctx.issues
        .createComment(issueId, buildIssueLimitNotice(deps.limits.perIssuePerHour), companyId)
        .catch((error: unknown) => {
          ctx.logger.warn("limit notice not written", { issueId, error: String(error) });
        });
    }
  }
}
