import { classifyNotifyEvent, type DomainEventLike, type NotifyEvent } from "../domain/classify.js";
import { actionButtons, encodeAnswerButton } from "../domain/answers.js";
import { buildNotifyMessage } from "../domain/message.js";
import type { BoardNotifyPorts } from "./ports.js";

/** Repeats of the same news inside this window are dropped. */
export const NOTIFY_DEDUPE_WINDOW_MS = 10 * 60_000;
/** One status update per task and person in this window; later ones are bundled. */
export const STATUS_UPDATE_WINDOW_MS = 10 * 60_000;
/** Agent messages and questions per task and person in one hour, whatever their kind. */
export const CONVERSATION_CAP_PER_HOUR = 6;
const HOUR_MS = 60 * 60_000;

const isConversation = (notify: NotifyEvent) => notify.kind === "agent_message" || notify.kind === "question_open";

/**
 * Tells the responsible person, outside Paperclip, when an approval is
 * needed, they must act on a task, a task finishes, a run fails, an agent
 * writes to them or asks them something. One message per event; repeats are
 * dropped in memory, and a matter already delivered (kept in the sent
 * messages) is not sent again after a restart. An action that could not be
 * delivered is handed on, since the person does not know about it. Agent status updates are paced
 * and bundled, and a hard cap per task and person stops a flood.
 */
export function createHandleNotifyEvent(ports: BoardNotifyPorts) {
  const recent = new Map<string, number>();
  const conversationLog = new Map<string, number[]>();
  const lastStatusAt = new Map<string, number>();
  const heldStatus = new Map<string, { notify: NotifyEvent; userId: string; count: number }>();
  const later = ports.later ?? ((ms: number, run: () => void) => { setTimeout(run, ms).unref?.(); });

  function claim(key: string, now: number): boolean {
    for (const [other, at] of recent) if (now - at >= NOTIFY_DEDUPE_WINDOW_MS) recent.delete(other);
    if (recent.has(key)) return false;
    recent.set(key, now);
    return true;
  }

  function withinCap(key: string, now: number): boolean {
    const times = (conversationLog.get(key) ?? []).filter((at) => now - at < HOUR_MS);
    if (times.length >= CONVERSATION_CAP_PER_HOUR) {
      conversationLog.set(key, times);
      return false;
    }
    times.push(now);
    conversationLog.set(key, times);
    return true;
  }

  async function deliver(notify: NotifyEvent, userId: string, bundledCount?: number) {
    const target = await ports.resolveTarget(notify.companyId, userId);
    if (!target) return;
    const context = await ports.readContext(notify);
    const text = buildNotifyMessage(notify, { ...context, baseUrl: ports.baseUrl, bundledCount });
    const answers = notify.kind === "question_open" ? context.answers ?? [] : [];
    const buttons = notify.kind === "action_needed" && notify.issueId
      ? actionButtons(notify.issueId)
      : answers.map((answer, index) => ({ customId: encodeAnswerButton(notify.entityId, index), label: answer.label }));
    const sent = await ports.send(target, text, buttons.length > 0 ? { buttons } : undefined);
    if (sent?.messageId && ports.recordSent) {
      await ports.recordSent({
        companyId: notify.companyId,
        endpointId: target.endpointId,
        recipientUserId: userId,
        providerChannelId: sent.channelId,
        providerMessageId: sent.messageId,
        kind: notify.kind,
        issueId: notify.issueId,
        interactionId: notify.kind === "question_open" ? notify.entityId : null,
        optionIds: answers.map((answer) => answer.optionId),
      }).catch((error) => ports.log("warn", "sent board notification not kept for answers", {
        entityId: notify.entityId,
        detail: error instanceof Error ? error.message : String(error),
      }));
    }
    ports.log("info", "board notification delivered", { kind: notify.kind, entityId: notify.entityId, channel: target.channel });
  }

  function report(notify: NotifyEvent, error: unknown, userId?: string) {
    ports.log("warn", "board notification not delivered", {
      kind: notify.kind,
      entityId: notify.entityId,
      detail: error instanceof Error ? error.message : String(error),
    });
    if (notify.kind !== "action_needed" || !userId || !ports.onNotDelivered) return;
    void ports.onNotDelivered(notify, userId).catch((repairError) => ports.log("warn", "undelivered action not handed on", {
      entityId: notify.entityId,
      detail: repairError instanceof Error ? repairError.message : String(repairError),
    }));
  }

  function flushStatus(key: string) {
    const held = heldStatus.get(key);
    if (!held) return;
    heldStatus.delete(key);
    const now = ports.now();
    lastStatusAt.set(key, now);
    if (!withinCap(key, now)) {
      ports.log("info", "agent message held back", { kind: held.notify.kind, entityId: held.notify.entityId, reason: "hourly cap" });
      return;
    }
    void deliver(held.notify, held.userId, held.count).catch((error) => report(held.notify, error));
  }

  return async function handleNotifyEvent(event: DomainEventLike): Promise<void> {
    const notify = classifyNotifyEvent(event);
    if (!notify) return;
    let userId: string | null = null;
    try {
      userId = notify.recipientUserId ?? await ports.defaultRecipient(notify.companyId);
      if (!userId) return;
      const now = ports.now();
      if (!claim(`${userId}:${notify.dedupeKey}`, now)) return;
      if (ports.alreadyDelivered && await ports.alreadyDelivered(notify, userId)) return;
      const preferences = await ports.readPreferences(notify.companyId, userId);
      if (preferences[notify.kind] === false) return;
      if (isConversation(notify)) {
        const key = `${userId}:${notify.issueId ?? notify.entityId}`;
        if (notify.messageKind === "status") {
          const last = lastStatusAt.get(key);
          if (last !== undefined && now - last < STATUS_UPDATE_WINDOW_MS) {
            const held = heldStatus.get(key);
            heldStatus.set(key, { notify, userId, count: (held?.count ?? 0) + 1 });
            if (!held) later(last + STATUS_UPDATE_WINDOW_MS - now, () => flushStatus(key));
            return;
          }
          lastStatusAt.set(key, now);
        }
        if (!withinCap(key, now)) {
          ports.log("info", "agent message held back", { kind: notify.kind, entityId: notify.entityId, reason: "hourly cap" });
          return;
        }
      }
      await deliver(notify, userId);
    } catch (error) {
      report(notify, error, userId ?? undefined);
    }
  };
}
