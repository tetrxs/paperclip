import type { NotifyEvent } from "./classify.js";

const MAX_LENGTH = 400;

export interface NotifyMessageContext {
  issue: { identifier: string | null; title: string; issuePrefix: string | null } | null;
  approvalTitle: string | null;
  agentName: string | null;
  /** Public URL of the instance; links are left out without one. */
  baseUrl: string | null;
}

const HEADLINES: Record<NotifyEvent["kind"], string> = {
  approval_needed: "Approval needed",
  issue_blocked: "Blocked",
  issue_done: "Done",
  run_failed: "Run failed",
};

/** A short plain-text message: what happened, which task, and a link. */
export function buildNotifyMessage(
  event: Pick<NotifyEvent, "kind" | "entityId" | "detail">,
  context: NotifyMessageContext,
): string {
  const { issue } = context;
  const taskLine = issue ? [issue.identifier, issue.title].filter(Boolean).join(" ") : null;
  const who = context.agentName ? ` (${context.agentName})` : "";
  const base = context.baseUrl?.replace(/\/+$/, "") ?? null;
  const prefix = issue?.issuePrefix ?? null;

  const lines: string[] = [];
  if (event.kind === "approval_needed") {
    lines.push(context.approvalTitle ? `${HEADLINES.approval_needed}: ${context.approvalTitle}` : HEADLINES.approval_needed);
    if (taskLine) lines.push(taskLine);
  } else {
    lines.push(taskLine ? `${HEADLINES[event.kind]}: ${taskLine}${who}` : `${HEADLINES[event.kind]}${who}`);
  }
  if (event.detail) lines.push(event.detail);
  if (base && prefix) {
    if (event.kind === "approval_needed") lines.push(`${base}/${prefix}/approvals/${event.entityId}`);
    else if (issue?.identifier) lines.push(`${base}/${prefix}/issues/${issue.identifier}`);
  }
  const message = lines.join("\n");
  return message.length > MAX_LENGTH ? `${message.slice(0, MAX_LENGTH - 1)}…` : message;
}
