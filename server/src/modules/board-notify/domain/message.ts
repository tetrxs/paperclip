import type { AnswerButton } from "./answers.js";
import type { NotifyEvent } from "./classify.js";

const MAX_LENGTH = 400;
/** Agent messages and questions carry the agent's words; Discord allows 2000 characters. */
const MAX_CONVERSATION_LENGTH = 1500;
const clip = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

export interface NotifyMessageContext {
  issue: { identifier: string | null; title: string; issuePrefix: string | null } | null;
  approvalTitle: string | null;
  agentName: string | null;
  /** The agent's own words, for agent messages. */
  messageText?: string | null;
  /** The open question and its options. */
  question?: { prompt: string; options: string[] } | null;
  /** One-click answers to the question, when it takes only one click. */
  answers?: AnswerButton[];
  /** Earlier status updates folded into this one. */
  bundledCount?: number;
  /** Public URL of the instance; links are left out without one. */
  baseUrl: string | null;
}

const HEADLINES: Record<NotifyEvent["kind"], string> = {
  approval_needed: "Approval needed",
  issue_blocked: "Blocked",
  issue_done: "Done",
  run_failed: "Run failed",
  agent_message: "Message",
  question_open: "Question",
  action_needed: "Action needed",
  connection_outage: "App failing",
};

const MESSAGE_LABELS: Record<string, string> = { result: "result", problem: "problem", status: "update" };

/** A short plain-text message: what happened, which task, and a link. */
export function buildNotifyMessage(
  event: Pick<NotifyEvent, "kind" | "entityId" | "detail" | "messageKind">,
  context: NotifyMessageContext,
): string {
  const { issue } = context;
  const taskLine = issue ? [issue.identifier, issue.title].filter(Boolean).join(" ") : null;
  const who = context.agentName ? ` (${context.agentName})` : "";
  const base = context.baseUrl?.replace(/\/+$/, "") ?? null;
  const prefix = issue?.issuePrefix ?? null;

  const lines: string[] = [];
  const agent = context.agentName ?? "An agent";
  const onTask = taskLine ? ` on ${taskLine}` : "";
  if (event.kind === "agent_message") {
    const label = context.bundledCount && context.bundledCount > 1
      ? `${context.bundledCount} updates`
      : MESSAGE_LABELS[event.messageKind ?? "status"] ?? "message";
    lines.push(`${agent}, ${label}${onTask}:`);
    if (context.messageText) lines.push(clip(context.messageText.trim(), 1200));
  } else if (event.kind === "question_open") {
    lines.push(`${agent} asks${onTask}:`);
    if (context.question) {
      lines.push(clip(context.question.prompt, 600));
      context.question.options.slice(0, 9).forEach((option, index) => lines.push(`${index + 1}. ${clip(option, 80)}`));
    }
  } else if (event.kind === "approval_needed") {
    lines.push(context.approvalTitle ? `${HEADLINES.approval_needed}: ${context.approvalTitle}` : HEADLINES.approval_needed);
    if (taskLine) lines.push(taskLine);
  } else {
    lines.push(taskLine ? `${HEADLINES[event.kind]}: ${taskLine}${who}` : `${HEADLINES[event.kind]}${who}`);
  }
  if (event.detail) lines.push(event.detail);
  if (event.kind === "connection_outage") lines.push("Agents continue without it. Fix it or remove it under Connectors; the next working call closes this.");
  if (base && prefix) {
    if (event.kind === "approval_needed") lines.push(`${base}/${prefix}/approvals/${event.entityId}`);
    else if (issue?.identifier) lines.push(`${base}/${prefix}/issues/${issue.identifier}`);
  }
  const message = lines.join("\n");
  const max = event.kind === "agent_message" || event.kind === "question_open" ? MAX_CONVERSATION_LENGTH : MAX_LENGTH;
  return clip(message, max);
}
