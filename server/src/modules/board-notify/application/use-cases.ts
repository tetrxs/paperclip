import { classifyNotifyEvent, type DomainEventLike } from "../domain/classify.js";
import { buildNotifyMessage } from "../domain/message.js";
import type { BoardNotifyPorts } from "./ports.js";

/** Repeats of the same news inside this window are dropped. */
export const NOTIFY_DEDUPE_WINDOW_MS = 10 * 60_000;

/**
 * Tells the responsible person, outside Paperclip, when an approval is
 * needed, a task gets blocked or finished, or a run fails. One message per
 * event; repeats are dropped in memory (a restart only forgets the window).
 */
export function createHandleNotifyEvent(ports: BoardNotifyPorts) {
  const recent = new Map<string, number>();

  function claim(key: string, now: number): boolean {
    for (const [other, at] of recent) if (now - at >= NOTIFY_DEDUPE_WINDOW_MS) recent.delete(other);
    if (recent.has(key)) return false;
    recent.set(key, now);
    return true;
  }

  return async function handleNotifyEvent(event: DomainEventLike): Promise<void> {
    const notify = classifyNotifyEvent(event);
    if (!notify) return;
    try {
      const userId = notify.recipientUserId ?? await ports.defaultRecipient(notify.companyId);
      if (!userId) return;
      if (!claim(`${userId}:${notify.dedupeKey}`, ports.now())) return;
      const preferences = await ports.readPreferences(notify.companyId, userId);
      if (!preferences[notify.kind]) return;
      const target = await ports.resolveTarget(notify.companyId, userId);
      if (!target) return;
      const context = await ports.readContext(notify);
      const text = buildNotifyMessage(notify, { ...context, baseUrl: ports.baseUrl });
      await ports.send(target, text);
      ports.log("info", "board notification delivered", { kind: notify.kind, entityId: notify.entityId, channel: target.channel });
    } catch (error) {
      ports.log("warn", "board notification not delivered", {
        kind: notify.kind,
        entityId: notify.entityId,
        detail: error instanceof Error ? error.message : String(error),
      });
    }
  };
}
