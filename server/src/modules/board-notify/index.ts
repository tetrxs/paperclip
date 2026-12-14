import type { Db } from "@paperclipai/db";
import { createAnswerStore, createSentMessageStore, type AnswerStoreDeps } from "./adapters/answers-postgres.js";
import { createBoardNotifyStore } from "./adapters/postgres.js";
import { sendDiscordDirectMessage } from "./adapters/discord.js";
import type { BoardNotifyPorts } from "./application/ports.js";
import { createHandleAnswers } from "./application/answers.js";
import { createHandleNotifyEvent } from "./application/use-cases.js";
import type { DomainEventLike } from "./domain/classify.js";

export { NOTIFY_KINDS, type NotifyKind } from "./domain/classify.js";
export { createBoardNotifyStore } from "./adapters/postgres.js";
export type { ButtonInput, ReplyInput } from "./application/answers.js";

export interface BoardNotifyHost {
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
  /** Public URL of this instance, for links in messages. */
  baseUrl: string | null;
}

export type BoardNotifyDeps = {
  /** Overrides delivery; a test passes a recorder. */
  send?: BoardNotifyPorts["send"];
  now?: () => number;
  /** A person had to act and could not be told: the task needs another next actor. */
  repairUnreached?: (input: { companyId: string; issueId: string }) => Promise<unknown>;
};

/**
 * Composes board notifications: approval needed, an action the person must
 * take (with done and cannot buttons), task done, run failed, an agent's
 * message and an agent's open question reach the responsible person as a
 * Discord DM from the company's bot. An action that cannot be delivered is
 * handed on through `repairUnreached`. The first four
 * are switchable; agent messages are paced and capped. `app.ts` feeds it every core domain event.
 */
export function createBoardNotify(db: Db, host: BoardNotifyHost, deps: BoardNotifyDeps = {}) {
  const store = createBoardNotifyStore(db);
  const sentMessages = createSentMessageStore(db);
  const handle = createHandleNotifyEvent({
    defaultRecipient: store.defaultRecipient,
    readPreferences: store.readPreferences,
    resolveTarget: store.resolveTarget,
    readContext: store.readContext,
    send: deps.send ?? (async (target, text, options) => {
      const botToken = await store.botToken(target.endpointId);
      return sendDiscordDirectMessage({ botToken, recipientId: target.externalUserId, content: text, buttons: options?.buttons });
    }),
    recordSent: sentMessages.recordSent,
    alreadyDelivered: sentMessages.alreadyDelivered,
    onNotDelivered: deps.repairUnreached
      ? async (event) => {
        if (!event.issueId) return;
        const outcome = await deps.repairUnreached!({ companyId: event.companyId, issueId: event.issueId });
        host.log("info", "undelivered action handed on", { issueId: event.issueId, outcome });
      }
      : undefined,
    log: host.log,
    now: deps.now ?? Date.now,
    baseUrl: host.baseUrl,
  });
  return { onDomainEvent: (event: DomainEventLike) => handle(event) };
}

/**
 * The way back: a reply to a notice becomes the person's comment in the task,
 * and an answer button answers the question. The chat service calls it before
 * its own handling and stops when it returns true.
 */
export function createBoardNotifyAnswers(
  db: Db,
  deps: AnswerStoreDeps & { tell?: (endpointId: string, externalUserId: string, text: string) => Promise<void> },
) {
  const store = createAnswerStore(db, deps);
  const notifyStore = createBoardNotifyStore(db);
  return createHandleAnswers({
    ...store,
    tell: deps.tell ?? (async (endpointId, externalUserId, text) => {
      const botToken = await notifyStore.botToken(endpointId);
      await sendDiscordDirectMessage({ botToken, recipientId: externalUserId, content: text });
    }),
    log: deps.log,
  });
}
