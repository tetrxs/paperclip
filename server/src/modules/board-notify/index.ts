import type { Db } from "@paperclipai/db";
import { createBoardNotifyStore } from "./adapters/postgres.js";
import { sendDiscordDirectMessage } from "./adapters/discord.js";
import type { BoardNotifyPorts } from "./application/ports.js";
import { createHandleNotifyEvent } from "./application/use-cases.js";
import type { DomainEventLike } from "./domain/classify.js";

export { NOTIFY_KINDS, type NotifyKind } from "./domain/classify.js";
export { createBoardNotifyStore } from "./adapters/postgres.js";

export interface BoardNotifyHost {
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
  /** Public URL of this instance, for links in messages. */
  baseUrl: string | null;
}

export type BoardNotifyDeps = {
  /** Overrides delivery; a test passes a recorder. */
  send?: BoardNotifyPorts["send"];
  now?: () => number;
};

/**
 * Composes board notifications: approval needed, task blocked, task done, run
 * failed, an agent's message and an agent's open question reach the
 * responsible person as a Discord DM from the company's bot. The first four
 * are switchable; agent messages are paced and capped. `app.ts` feeds it every core domain event.
 */
export function createBoardNotify(db: Db, host: BoardNotifyHost, deps: BoardNotifyDeps = {}) {
  const store = createBoardNotifyStore(db);
  const handle = createHandleNotifyEvent({
    defaultRecipient: store.defaultRecipient,
    readPreferences: store.readPreferences,
    resolveTarget: store.resolveTarget,
    readContext: store.readContext,
    send: deps.send ?? (async (target, text) => {
      const botToken = await store.botToken(target.endpointId);
      await sendDiscordDirectMessage({ botToken, recipientId: target.externalUserId, content: text });
    }),
    log: host.log,
    now: deps.now ?? Date.now,
    baseUrl: host.baseUrl,
  });
  return { onDomainEvent: (event: DomainEventLike) => handle(event) };
}
