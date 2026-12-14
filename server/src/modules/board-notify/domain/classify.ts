/**
 * `issue_blocked` is no longer produced: a block a person must lift is an
 * `action_needed`, and a block an agent owns is no news for a person. The kind
 * stays so stored preferences keep their meaning.
 */
export const NOTIFY_KINDS = ["approval_needed", "issue_blocked", "issue_done", "run_failed", "agent_message", "question_open", "action_needed", "connection_outage"] as const;
export type NotifyKind = (typeof NOTIFY_KINDS)[number];

/** What an agent can tell a person on its own: a result, a problem, or a status update. */
export const AGENT_MESSAGE_KINDS = ["result", "problem", "status"] as const;
export type AgentMessageKind = (typeof AGENT_MESSAGE_KINDS)[number];

/** The core domain event fields the notifier reads. */
export interface DomainEventLike {
  eventType: string;
  companyId?: string | null;
  entityId?: string | null;
  entityType?: string | null;
  actorType?: string | null;
  actorId?: string | null;
  payload?: unknown;
}

export interface NotifyEvent {
  kind: NotifyKind;
  companyId: string;
  /** The approval, issue or run the event is about. */
  entityId: string;
  issueId: string | null;
  /** From the event; null means "use the company's default responsible person". */
  recipientUserId: string | null;
  /** Same key, same news: the second one within the dedupe window is dropped. */
  dedupeKey: string;
  detail: string | null;
  /** Set for agent messages. */
  messageKind?: AgentMessageKind;
  /** Set for `action_needed`: a block the person must lift, or a task handed to them. */
  matter?: ActionMatter;
}

export type ActionMatter = "blocked" | "assigned";

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);

function firstLine(value: unknown): string | null {
  const line = text(value)?.split("\n").map((part) => part.trim()).find(Boolean);
  return line ? line.slice(0, 240) : null;
}

/** A person acts next: the block names the board or a person as the one who lifts it. */
function actionForBlock(
  event: DomainEventLike, companyId: string, issueId: string, payload: Record<string, unknown>, responsibleUserId: string | null,
): NotifyEvent | null {
  const descriptor = record(payload.unblockDescriptor);
  const owner = descriptor.owner;
  let recipientUserId: string | null;
  let detail: string | null;
  if (owner === "board") {
    recipientUserId = responsibleUserId;
    detail = text(descriptor.action);
  } else if (text(record(owner).userId)) {
    recipientUserId = text(record(owner).userId);
    detail = text(descriptor.action);
  } else if (!payload.unblockDescriptor && text(payload.recoveryOwnerType) === "board") {
    recipientUserId = responsibleUserId;
    detail = "Paperclip stopped retrying and handed it to you.";
  } else {
    // An agent lifts it, or nobody is named: no person has to act.
    return null;
  }
  if (event.actorType === "user" && recipientUserId && event.actorId === recipientUserId) return null;
  return {
    kind: "action_needed", companyId, entityId: issueId, issueId, recipientUserId,
    dedupeKey: `action_needed:${issueId}:blocked:${detail ?? ""}`, detail, matter: "blocked",
  };
}

/** A person acts next: the task, or its review stage, was handed to them. */
function actionForHandover(
  event: DomainEventLike, companyId: string, issueId: string, payload: Record<string, unknown>, status: string | null,
): NotifyEvent | null {
  const change = record(record(payload.changes).assigneeUserId);
  const to = text(payload.assigneeUserId) ?? text(change.to);
  if (!to || (status && ["done", "cancelled"].includes(status))) return null;
  const previous = record(payload._previous);
  const from = "assigneeUserId" in previous ? text(previous.assigneeUserId) : text(change.from);
  if (from === to) return null;
  // Whoever takes a task themselves needs no message about it.
  if (event.actorType === "user" && event.actorId === to) return null;
  return {
    kind: "action_needed", companyId, entityId: issueId, issueId, recipientUserId: to,
    dedupeKey: `action_needed:${issueId}:assigned:${to}`, detail: "Assigned to you.", matter: "assigned",
  };
}

/**
 * Picks the moments a person wants to hear about from the core domain
 * events: an approval is needed, a person has to act on a task (lift a block,
 * take a handed-over task or review), a task finished, a run failed, an agent
 * wrote or asked. Everything else, and what the person did themselves, returns null.
 */
export function classifyNotifyEvent(event: DomainEventLike): NotifyEvent | null {
  const companyId = text(event.companyId);
  const entityId = text(event.entityId);
  if (!companyId || !entityId) return null;
  const payload = record(event.payload);
  const recipientUserId = text(payload.responsibleUserId);

  let kind: NotifyKind;
  let issueId: string | null = null;
  let detail: string | null = null;
  switch (event.eventType) {
    case "approval.created": {
      kind = "approval_needed";
      const issueIds = Array.isArray(payload.issueIds) ? payload.issueIds : [];
      issueId = text(issueIds[0]) ?? text(payload.issueId);
      break;
    }
    case "issue.updated": {
      // Route updates carry status and _previous; native status decisions carry toStatus and fromStatus.
      const to = text(payload.toStatus) ?? text(payload.status);
      // Recovery escalations carry previousStatus.
      const from = text(payload.fromStatus) ?? text(record(payload._previous).status) ?? text(payload.previousStatus);
      if (to === "done" && from !== to) {
        kind = "issue_done";
        issueId = entityId;
        break;
      }
      if (to === "blocked" && from !== to) return actionForBlock(event, companyId, entityId, payload, recipientUserId);
      return actionForHandover(event, companyId, entityId, payload, to);
    }
    case "agent.run.failed": {
      kind = "run_failed";
      issueId = text(payload.issueId);
      detail = firstLine(payload.error) ?? text(payload.errorCode);
      break;
    }
    case "issue.comment.created": {
      // An agent marks a comment as a message for its person; ordinary comments stay in the task.
      const messageKind = text(payload.messageKind);
      const commentId = text(payload.commentId);
      if (event.actorType !== "agent" || !commentId || !AGENT_MESSAGE_KINDS.includes(messageKind as AgentMessageKind)) return null;
      return {
        kind: "agent_message", companyId, entityId: commentId, issueId: entityId, recipientUserId,
        dedupeKey: `agent_message:${commentId}`, detail: null, messageKind: messageKind as AgentMessageKind,
      };
    }
    case "issue.interaction.created": {
      // A question card from an agent for a person; questions to agents stay inside Paperclip.
      const interactionId = text(payload.interactionId);
      if (event.actorType !== "agent" || !interactionId || text(payload.addresseeAgentId)) return null;
      if (text(payload.interactionKind) !== "ask_user_questions" && text(payload.interactionKind) !== "request_confirmation") return null;
      return {
        kind: "question_open", companyId, entityId: interactionId, issueId: entityId,
        recipientUserId: text(payload.addresseeUserId) ?? recipientUserId,
        dedupeKey: `question_open:${interactionId}`, detail: null,
      };
    }
    case "connection.outage_opened": {
      // A connection agents call started failing: one message per outage, no task.
      const connectionId = text(payload.connectionId);
      if (!connectionId) return null;
      return {
        kind: "connection_outage", companyId, entityId, issueId: null, recipientUserId: null,
        dedupeKey: `connection_outage:${entityId}`, detail: text(payload.summary),
      };
    }
    default:
      return null;
  }

  if (event.actorType === "user" && recipientUserId && event.actorId === recipientUserId) return null;
  // Retries of one task fail one after another; the person needs to hear it once.
  const dedupeSubject = kind === "run_failed" ? issueId ?? entityId : entityId;
  return { kind, companyId, entityId, issueId, recipientUserId, dedupeKey: `${kind}:${dedupeSubject}`, detail };
}
