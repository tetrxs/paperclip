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
