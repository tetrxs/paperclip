/**
 * Answers that come back from a person's channel: which questions get one-click
 * buttons, and how a button names its question. A question that needs more than
 * one click (several questions, multiple choice, more than five options) keeps
 * only its link to the task. Confirmations get no buttons: tool actions and
 * secret approvals can hang on them, and those are checked only in Paperclip.
 */

export const ANSWER_BUTTON_PREFIX = "pcbn:";
const MAX_BUTTONS = 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface AnswerButton {
  label: string;
  questionId: string;
  optionId: string;
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const label = (value: unknown, fallback: string) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : fallback);

export function buttonsForQuestion(interaction: { kind: string; payload: unknown }): AnswerButton[] {
  const payload = record(interaction.payload);
  if (interaction.kind !== "ask_user_questions") return [];
  const questions = Array.isArray(payload.questions) ? payload.questions.map(record) : [];
  if (questions.length !== 1) return [];
  const question = questions[0]!;
  const options = Array.isArray(question.options) ? question.options.map(record) : [];
  if (question.selectionMode !== "single" || options.length === 0 || options.length > MAX_BUTTONS) return [];
  if (typeof question.id !== "string") return [];
  return options
    .filter((option) => typeof option.id === "string")
    .map((option) => ({ label: label(option.label, String(option.id)), questionId: question.id as string, optionId: option.id as string }));
}

export function encodeAnswerButton(interactionId: string, index: number): string {
  return `${ANSWER_BUTTON_PREFIX}${interactionId}:${index}`;
}

export function decodeAnswerButton(actionId: string): { interactionId: string; index: number } | null {
  if (!actionId.startsWith(ANSWER_BUTTON_PREFIX)) return null;
  const [interactionId, index] = actionId.slice(ANSWER_BUTTON_PREFIX.length).split(":");
  if (!interactionId || !UUID.test(interactionId) || !index || !/^\d$/.test(index)) return null;
  return { interactionId, index: Number(index) };
}

/** What the person's click on an action button means for the task. */
export type ActionChoice = "done" | "cannot";
const ACTION_PREFIX = `${ANSWER_BUTTON_PREFIX}act:`;
const ACTION_CHOICES: { choice: ActionChoice; label: string; reply: string }[] = [
  { choice: "done", label: "Done", reply: "Done: I did what was asked." },
  { choice: "cannot", label: "Can't do it", reply: "I can't do this. Please find another way." },
];

/** A person must act on a task: they can say they did it, or that they cannot. */
export function actionButtons(issueId: string): { customId: string; label: string }[] {
  return ACTION_CHOICES.map((entry, index) => ({ customId: `${ACTION_PREFIX}${issueId}:${index}`, label: entry.label }));
}

export function decodeActionButton(actionId: string): { issueId: string; choice: ActionChoice } | null {
  if (!actionId.startsWith(ACTION_PREFIX)) return null;
  const [issueId, index] = actionId.slice(ACTION_PREFIX.length).split(":");
  if (!issueId || !UUID.test(issueId) || !index || !/^\d$/.test(index)) return null;
  const entry = ACTION_CHOICES[Number(index)];
  return entry ? { issueId, choice: entry.choice } : null;
}

/** The comment a click leaves in the task, in the person's name. */
export function actionReply(choice: ActionChoice): string {
  return ACTION_CHOICES.find((entry) => entry.choice === choice)!.reply;
}
