import { boolean, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";

/**
 * Which moments a person wants to hear about outside Paperclip, per company.
 * No row means every kind is on; nothing is sent until the person has a linked
 * delivery channel (a Discord identity linked to a company bot).
 */
export const userNotificationPreferences = pgTable("user_notification_preferences", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull(),
  approvalNeeded: boolean("approval_needed").notNull().default(true),
  issueBlocked: boolean("issue_blocked").notNull().default(true),
  issueDone: boolean("issue_done").notNull().default(true),
  runFailed: boolean("run_failed").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  companyUserUq: uniqueIndex("user_notification_preferences_company_user_uq").on(table.companyId, table.userId),
}));
