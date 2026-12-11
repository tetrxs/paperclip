import { index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { issues } from "./issues.js";

/**
 * A direct message the board notifier sent to a person, so the person's
 * answer (a reply to it, or a click on one of its buttons) can find its way
 * back to the task and question it was about.
 */
export const boardNotifyMessages = pgTable("board_notify_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  endpointId: uuid("endpoint_id").notNull(),
  recipientUserId: text("recipient_user_id").notNull(),
  providerChannelId: text("provider_channel_id").notNull(),
  providerMessageId: text("provider_message_id").notNull(),
  kind: text("kind").notNull(),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "cascade" }),
  interactionId: uuid("interaction_id"),
  /** The option ids behind the message's buttons, in button order. */
  optionIds: jsonb("option_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  endpointMessageUq: uniqueIndex("board_notify_messages_endpoint_message_uq").on(table.endpointId, table.providerMessageId),
  companyIssueIdx: index("board_notify_messages_company_issue_idx").on(table.companyId, table.issueId),
}));
