import type { Db } from "@paperclipai/db";
import { createPostgresOutageStore } from "./adapters/postgres.js";
import type { OutagePorts } from "./application/ports.js";
import { createConnectionOutages } from "./application/use-cases.js";

export type { OutageRecord } from "./application/ports.js";
export { outageSummary } from "./domain/outages.js";

export interface ConnectionOutagesHost {
  notifyOpened: OutagePorts["notifyOpened"];
  log: OutagePorts["log"];
}

/**
 * A failing connection becomes one outage: recorded once, told once, shown to
 * agents in their run context, closed by the next successful call or passing
 * health check. The tool gateway reports every finished call to `observeCall`;
 * the health check reports success to `connectionRecovered`.
 */
export function createConnectionOutagesModule(db: Db, host: ConnectionOutagesHost) {
  return createConnectionOutages({ ...createPostgresOutageStore(db), ...host, now: () => new Date() });
}

export type ConnectionOutagesModule = ReturnType<typeof createConnectionOutagesModule>;
