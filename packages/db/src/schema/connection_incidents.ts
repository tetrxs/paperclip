import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { companies } from "./companies.js";
import { toolConnections } from "./tool_access.js";

/**
 * A connection that fails when agents call it: open from the first failed
 * call until the next successful one. The person hears about it once; agents
 * see it in their run context and continue without the connection.
 */
export const connectionIncidents = pgTable("connection_incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  connectionId: uuid("connection_id").notNull().references(() => toolConnections.id, { onDelete: "cascade" }),
  /** open, closed */
  status: text("status").notNull(),
  firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull(),
  failureCount: integer("failure_count").notNull().default(1),
  lastErrorCode: text("last_error_code"),
  lastErrorMessage: text("last_error_message"),
  /** When the person was told; null until then. */
  notifiedAt: timestamp("notified_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  openPerConnectionUq: uniqueIndex("connection_incidents_open_connection_uq").on(table.connectionId).where(sql`${table.status} = 'open'`),
  companyStatusIdx: index("connection_incidents_company_status_idx").on(table.companyId, table.status),
}));
