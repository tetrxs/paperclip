import { actionReply, buttonsForQuestion, decodeActionButton, decodeAnswerButton } from "../domain/answers.js";
import type { SentRecord } from "./ports.js";

/** A question card as stored in the task. */
export interface OpenQuestion {
  id: string;
  issueId: string;
  status: string;
  kind: string;
  payload: unknown;
  /** Who may answer, as stored on the card; read by `mayAnswer`. */
  audience?: unknown;
}

export interface AnswerPorts {
  findSent(endpointId: string, providerMessageId: string): Promise<SentRecord | null>;
  readQuestion(companyId: string, interactionId: string): Promise<OpenQuestion | null>;
  /** Paperclip's own resolver rules: addressee, human only, not the creator. */
  mayAnswer(question: OpenQuestion, userId: string): boolean;
  answer(record: SentRecord, question: OpenQuestion, choice: { questionId: string; optionId: string }, userId: string): Promise<void>;
  /** Adds the person's comment to the task and wakes the assignee. */
  addReply(record: SentRecord, body: string, userId: string): Promise<{ identifier: string | null }>;
  /** A short note back to the person in the same channel. */
  tell(endpointId: string, externalUserId: string, text: string): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}

export interface ReplyInput {
  endpointId: string;
  externalUserId: string;
  /** The Paperclip user linked to the sender; null when nobody is linked. */
  userId: string | null;
  messageId: string;
  replyToMessageId: string | null;
  text: string;
}

export interface ButtonInput {
  endpointId: string;
  externalUserId: string;
  userId: string;
  actionId: string;
  messageId: string;
}

const MAX_REPLY_LENGTH = 4000;
const SEEN_LIMIT = 500;

/**
 * Brings a person's answer from their DMs back into Paperclip: a reply to one
 * of the notifier's messages becomes their comment in the task, and a click on
 * an answer button answers the question as if they had clicked it in the task.
 * Anything else stays with the chat as before.
 */
export function createHandleAnswers(ports: AnswerPorts) {
  const seenReplies = new Set<string>();

  async function tell(input: { endpointId: string; externalUserId: string }, text: string) {
    await ports.tell(input.endpointId, input.externalUserId, text).catch((error) => {
      ports.log("warn", "answer confirmation not delivered", { detail: error instanceof Error ? error.message : String(error) });
    });
  }

  async function reply(input: ReplyInput): Promise<boolean> {
    if (!input.replyToMessageId || !input.userId) return false;
    const body = input.text.trim().slice(0, MAX_REPLY_LENGTH);
    if (!body) return false;
    const record = await ports.findSent(input.endpointId, input.replyToMessageId);
    if (!record?.issueId || record.recipientUserId !== input.userId) return false;
    const key = `${input.endpointId}:${input.messageId}`;
    if (seenReplies.has(key)) return true;
    seenReplies.add(key);
    if (seenReplies.size > SEEN_LIMIT) seenReplies.delete(seenReplies.values().next().value!);
    const added = await ports.addReply(record, body, input.userId);
    ports.log("info", "reply added to task", { issueId: record.issueId, kind: record.kind });
    await tell(input, added.identifier ? `Added to ${added.identifier}.` : "Added to the task.");
    return true;
  }

  /** A click on done or cannot under an action message: the person's word goes into the task. */
  async function actionButton(input: ButtonInput, action: NonNullable<ReturnType<typeof decodeActionButton>>): Promise<boolean> {
    const refuse = async (reason: string, text: string) => {
      ports.log("info", "action button refused", { issueId: action.issueId, reason });
      await tell(input, text);
      return true;
    };
    const record = await ports.findSent(input.endpointId, input.messageId);
    if (!record || record.kind !== "action_needed" || record.issueId !== action.issueId) {
      return refuse("unknown message", "This button no longer works. Please answer in the task.");
    }
    if (record.recipientUserId !== input.userId) return refuse("other person", "This was sent to someone else.");
    try {
      const added = await ports.addReply(record, actionReply(action.choice), input.userId);
      ports.log("info", "action answered from chat", { issueId: action.issueId, choice: action.choice });
      await tell(input, added.identifier ? `Added to ${added.identifier}.` : "Added to the task.");
    } catch (error) {
      ports.log("warn", "action not answered from chat", { issueId: action.issueId, detail: error instanceof Error ? error.message : String(error) });
      await tell(input, "That did not work. Please answer in the task.");
    }
    return true;
  }

  async function button(input: ButtonInput): Promise<boolean> {
    const action = decodeActionButton(input.actionId);
    if (action) return actionButton(input, action);
    const decoded = decodeAnswerButton(input.actionId);
    if (!decoded) return false;
    const refuse = async (reason: string, text: string) => {
      ports.log("info", "answer button refused", { interactionId: decoded.interactionId, reason });
      await tell(input, text);
      return true;
    };
    const record = await ports.findSent(input.endpointId, input.messageId);
    if (!record || record.interactionId !== decoded.interactionId) return refuse("unknown message", "This button no longer works. Please answer in the task.");
    if (record.recipientUserId !== input.userId) return refuse("other person", "This question was sent to someone else.");
    const question = await ports.readQuestion(record.companyId, decoded.interactionId);
    if (!question || question.issueId !== record.issueId) return refuse("question gone", "This question no longer exists.");
    if (question.status !== "pending") return refuse("not pending", "This question is already answered.");
    const choice = buttonsForQuestion(question)[decoded.index];
    if (!choice || record.optionIds[decoded.index] !== choice.optionId) return refuse("question changed", "This question changed. Please answer in the task.");
    if (!ports.mayAnswer(question, input.userId)) return refuse("resolver policy", "You cannot answer this question. Please look at the task.");
    try {
      await ports.answer(record, question, { questionId: choice.questionId, optionId: choice.optionId }, input.userId);
    } catch (error) {
      ports.log("warn", "question not answered from chat", { interactionId: question.id, detail: error instanceof Error ? error.message : String(error) });
      await tell(input, "That did not work. Please answer in the task.");
      return true;
    }
    ports.log("info", "question answered from chat", { interactionId: question.id });
    await tell(input, `Answered: ${choice.label}`);
    return true;
  }

  return { reply, button };
}
