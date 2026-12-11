/** Marks comments written by this feature, so they never trigger a wake. */
export const NOTICE_MARKER = "[Erwähnungs-Wecker]";

/** First line of every prompt. Machine-readable, stays ASCII. */
export const PROMPT_HEADER_PREFIX = "[Erwaehnung] issue=";

const MAX_QUOTED_CHARS = 4000;

export interface MentionPromptInput {
  issueId: string;
  identifier: string | null;
  title: string;
  authorName: string;
  body: string;
}

export function buildMentionPrompt(input: MentionPromptInput): string {
  const label = input.identifier ?? input.issueId;
  const quoted = input.body.length > MAX_QUOTED_CHARS
    ? `${input.body.slice(0, MAX_QUOTED_CHARS)}\n[gekürzt]`
    : input.body;
  return [
    `${PROMPT_HEADER_PREFIX}${input.issueId}`,
    `${input.authorName} hat dich in ${label} „${input.title}“ erwähnt.`,
    "",
    "Kommentar:",
    quoted,
    "",
    `Lies die Aufgabe ${label} (GET /api/issues/${input.issueId} und ihre Kommentare) und antworte dort als Kommentar (POST /api/issues/${input.issueId}/comments).`,
    "Ändere Status oder Zuständigkeit der Aufgabe nur, wenn der Kommentar das ausdrücklich verlangt und deine Regeln es erlauben.",
    "Erwähne andere Agenten im Format [@Name](agent://<id>), dann werden sie ebenfalls geweckt.",
  ].join("\n");
}

export function buildIssueLimitNotice(perIssuePerHour: number): string {
  return `${NOTICE_MARKER} In dieser Aufgabe wurden in der letzten Stunde schon ${perIssuePerHour} Agenten per Erwähnung geweckt. `
    + "Weitere Erwähnungen wecken vorerst niemanden, damit sich die Agenten nicht endlos gegenseitig anstoßen.";
}
