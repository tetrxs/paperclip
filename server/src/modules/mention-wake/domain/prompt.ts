/** Marks comments written by mention wakes, so they never trigger a wake. */
export const MENTION_NOTICE_MARKER = "[mention-wake]";

/** First line of every prompt. Machine-readable, stays ASCII. */
export const MENTION_PROMPT_HEADER_PREFIX = "[mention] issue=";

const MAX_QUOTED_CHARS = 4000;

export interface MentionPromptComment {
  authorName: string;
  body: string;
}

export interface MentionPromptInput {
  issueId: string;
  identifier: string | null;
  title: string;
  /** Oldest first. More than one when mentions arrived while the agent was still answering. */
  comments: readonly MentionPromptComment[];
}

function quote(body: string): string {
  return body.length > MAX_QUOTED_CHARS ? `${body.slice(0, MAX_QUOTED_CHARS)}\n[truncated]` : body;
}

/** Prompt for an agent that one or more comments mention; the agent reads the issue and answers there. */
export function buildMentionPrompt(input: MentionPromptInput): string {
  const label = input.identifier ?? input.issueId;
  const authors = [...new Set(input.comments.map((comment) => comment.authorName))].join(", ");
  const lines = [
    `${MENTION_PROMPT_HEADER_PREFIX}${input.issueId}`,
    input.comments.length === 1
      ? `${authors} mentioned you in ${label} "${input.title}".`
      : `${authors} mentioned you ${input.comments.length} times in ${label} "${input.title}" while you were answering. Answer all of them.`,
  ];
  input.comments.forEach((comment, index) => {
    lines.push("", input.comments.length === 1 ? "Comment:" : `Comment ${index + 1} (${comment.authorName}):`, quote(comment.body));
  });
  lines.push(
    "",
    `Read issue ${label} (GET /api/issues/${input.issueId} and its comments) and answer there as a comment (POST /api/issues/${input.issueId}/comments).`,
    "Change the status or the assignee of the issue only if the comment asks for it and your instructions allow it.",
    "A mention only informs. To hand work over, use a review stage, a question card with addresseeAgentId, or blockedByIssueIds.",
    "Mention other agents as [@Name](agent://<id>) to wake them too.",
  );
  return lines.join("\n");
}

/** Prompt for the manager when agents keep mentioning each other on an issue without progress. */
export function buildLoopEscalationPrompt(input: {
  issueId: string;
  identifier: string | null;
  title: string;
  exchanges: number;
}): string {
  const label = input.identifier ?? input.issueId;
  return [
    `${MENTION_PROMPT_HEADER_PREFIX}${input.issueId}`,
    `Agents mentioned each other ${input.exchanges} times in ${label} "${input.title}" without a status change or a comment by a person.`,
    "Paperclip stopped waking agents by mention on this issue. You are the manager of its assignee.",
    "",
    `Read issue ${label} (GET /api/issues/${input.issueId} and its comments) and decide the next step: finish it, hand it over with a review stage, a question card with addresseeAgentId or blockedByIssueIds, or change the status.`,
  ].join("\n");
}

export function buildLoopNotice(exchanges: number, managerName: string | null): string {
  return `${MENTION_NOTICE_MARKER} Agents mentioned each other ${exchanges} times here without a status change or a comment by a person. `
    + "Mentions by agents wake nobody on this issue until that happens"
    + (managerName ? `; ${managerName} was asked to decide the next step.` : "; a person has to decide the next step.");
}

const SKIP_TEXT: Record<string, string> = {
  agent_paused: "is paused",
  agent_terminated: "is terminated",
  agent_pending_approval: "waits for approval",
  denied: "may not be woken by this author (agent interaction settings)",
  failed: "could not be woken",
};

/** Visible note for a mention that reached nobody. */
export function buildNotDeliveredNotice(agentName: string, reason: string, detail?: string | null): string {
  const why = SKIP_TEXT[reason] ?? reason;
  return `${MENTION_NOTICE_MARKER} The mention of ${agentName} was not delivered: ${agentName} ${why}${detail ? ` (${detail})` : ""}.`;
}
