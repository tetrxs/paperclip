/** Marks comments written by mention wakes, so they never trigger a wake. */
export const MENTION_NOTICE_MARKER = "[mention-wake]";

/** First line of every prompt. Machine-readable, stays ASCII. */
export const MENTION_PROMPT_HEADER_PREFIX = "[mention] issue=";

const MAX_QUOTED_CHARS = 4000;

export interface MentionPromptInput {
  issueId: string;
  identifier: string | null;
  title: string;
  authorName: string;
  body: string;
}

/** Prompt for an agent that a comment mentions; the agent reads the issue and answers there. */
export function buildMentionPrompt(input: MentionPromptInput): string {
  const label = input.identifier ?? input.issueId;
  const quoted = input.body.length > MAX_QUOTED_CHARS
    ? `${input.body.slice(0, MAX_QUOTED_CHARS)}\n[truncated]`
    : input.body;
  return [
    `${MENTION_PROMPT_HEADER_PREFIX}${input.issueId}`,
    `${input.authorName} mentioned you in ${label} "${input.title}".`,
    "",
    "Comment:",
    quoted,
    "",
    `Read issue ${label} (GET /api/issues/${input.issueId} and its comments) and answer there as a comment (POST /api/issues/${input.issueId}/comments).`,
    "Change the status or the assignee of the issue only if the comment asks for it and your instructions allow it.",
    "Mention other agents as [@Name](agent://<id>) to wake them too.",
  ].join("\n");
}

export function buildIssueLimitNotice(perIssuePerHour: number): string {
  return `${MENTION_NOTICE_MARKER} Mentions already woke ${perIssuePerHour} agents in this issue during the last hour. `
    + "Further mentions wake nobody for now, so agents cannot keep waking each other without end.";
}
