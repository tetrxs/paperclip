import type { Db } from "@paperclipai/db";
import { createConnectionOutagesModule, type ConnectionOutagesModule, type OutageRecord } from "../modules/connection-outages/index.js";
import { emitConnectionInvoked } from "./connector-telemetry.js";
import { logger } from "../middleware/logger.js";

type OutageListener = (outage: OutageRecord) => void | Promise<void>;
const listeners = new Set<OutageListener>();
const modules = new WeakMap<Db, ConnectionOutagesModule>();

/** Lets the board notifier hear about a new outage; returns the unsubscribe. */
export function subscribeConnectionOutages(listener: OutageListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One outage module per database. */
export function connectionOutagesFor(db: Db): ConnectionOutagesModule {
  let module = modules.get(db);
  if (!module) {
    module = createConnectionOutagesModule(db, {
      async notifyOpened(outage) {
        for (const listener of listeners) await listener(outage);
      },
      log(level, message, fields) {
        logger[level](fields, message);
      },
    });
    modules.set(db, module);
  }
  return module;
}

/**
 * A tool call on a connection finished: telemetry, and the connection's
 * outage state (opened on a failure of the app, closed on a success).
 */
export async function connectionCallSettled(db: Db, invocationId: string): Promise<void> {
  await Promise.all([
    emitConnectionInvoked(db, invocationId),
    connectionOutagesFor(db).observeCall(invocationId)
      .catch((error) => logger.warn({ invocationId, err: error }, "connection outage not observed")),
  ]);
}

/** The connection's health check passed: close its open outage. */
export async function connectionHealthPassed(db: Db, connectionId: string): Promise<void> {
  await connectionOutagesFor(db).connectionRecovered(connectionId)
    .catch((error) => logger.warn({ connectionId, err: error }, "connection outage not closed"));
}
