import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { companies } from "./companies.js";
import { projects } from "./projects.js";
import { issues } from "./issues.js";

/** An agent the other Paperclip shares with this link (cached roster entry). */
export type FederationPeerAgent = {
  id: string;
  name: string;
  title?: string | null;
  /** The agent's look (palette and built avatar); never an uploaded picture, that stays private. */
  appearance?: unknown;
  /** Short description: what the agent does. */
  description?: string | null;
  role?: string | null;
  icon?: string | null;
};

/**
 * A federation link: one project of this company paired with one project of
 * another Paperclip server. Each side keeps its own row; the pair shares only
 * public keys, addresses and the agents each side chose to share.
 */
export const federationLinks = pgTable("federation_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  projectId: uuid("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  /** Local display name of the other side, e.g. its company name. */
  name: text("name").notNull(),
  /** Short code shown on stand-in agents, e.g. "AG" in "AG · Paul". */
  shortCode: text("short_code").notNull(),
  /** invited | active | paused | removed */
  status: text("status").notNull().default("invited"),
  /** Set when the other side paused or removed the link. */
  peerStatus: text("peer_status"),
  /** Address the other side uses to reach this server. */
  selfUrl: text("self_url").notNull(),
  peerUrl: text("peer_url"),
  peerLinkId: uuid("peer_link_id"),
  peerCompanyName: text("peer_company_name"),
  peerProjectName: text("peer_project_name"),
  localPublicKey: text("local_public_key").notNull(),
  /** Ed25519 private key (PKCS8, base64), sealed with the instance secret key. */
  localPrivateKeySealed: text("local_private_key_sealed").notNull(),
  peerPublicKey: text("peer_public_key"),
  /** sha256 of the one-time invite secret while the invite is open. */
  inviteSecretHash: text("invite_secret_hash"),
  inviteExpiresAt: timestamp("invite_expires_at", { withTimezone: true }),
  /** Local agents the other side may talk to. */
  sharedAgentIds: jsonb("shared_agent_ids").$type<string[]>().notNull().default([]),
  /** Agents the other side shares with us, as last reported by it. */
  peerAgents: jsonb("peer_agents").$type<FederationPeerAgent[]>().notNull().default([]),
  /** push: both sides reach each other; pull: we cannot reach the peer, it fetches from us. */
  reachability: text("reachability").notNull().default("push"),
  lastContactAt: timestamp("last_contact_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdByUserId: text("created_by_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  companyProjectIdx: index("federation_links_company_project_idx").on(table.companyId, table.projectId),
  inviteHashUq: uniqueIndex("federation_links_invite_hash_uq").on(table.inviteSecretHash),
}));

/**
 * One conversation between agents across a link. Both sides share the
 * conversation id; each side maps it to its own issue. The key includes the
 * link, so two companies of one server can be paired with each other.
 */
export const federationConversations = pgTable("federation_conversations", {
  id: uuid("id").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull().references(() => federationLinks.id, { onDelete: "cascade" }),
  issueId: uuid("issue_id").references(() => issues.id, { onDelete: "set null" }),
  /** The local agent in this conversation (asker here, or the addressed agent). */
  localAgentId: uuid("local_agent_id"),
  /** The other server's agent in this conversation. */
  remoteAgentId: uuid("remote_agent_id"),
  /** Agent-to-agent hops since a person last spoke in this conversation. */
  hops: integer("hops").notNull().default(0),
  pausedAt: timestamp("paused_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  pk: primaryKey({ columns: [table.linkId, table.id] }),
  linkIssueIdx: index("federation_conversations_link_issue_idx").on(table.linkId, table.issueId),
}));

/** Payload of a federation message. Attachments travel inline only on the wire. */
export type FederationMessageBody = {
  text?: string;
  issueTitle?: string;
  issueIdentifier?: string | null;
  attachments?: Array<{ attachmentId?: string; name: string; contentType: string; byteSize: number }>;
  agents?: FederationPeerAgent[];
  fromName?: string;
  /** kind "learning": one shared learning, added or (with removed) taken back. */
  learning?: { id: string; text?: string; authorName?: string; createdAt?: string; removed?: boolean };
};

/**
 * Messages queued for or received from the other side. Outgoing rows are the
 * durable outbox; incoming rows guard against replays.
 */
export const federationMessages = pgTable("federation_messages", {
  /** Shared by both sides; unique per link and direction. */
  id: uuid("id").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull().references(() => federationLinks.id, { onDelete: "cascade" }),
  /** out | in */
  direction: text("direction").notNull(),
  /** message | roster | pause | unlink */
  kind: text("kind").notNull(),
  conversationId: uuid("conversation_id"),
  hop: integer("hop").notNull().default(0),
  fromAgentId: uuid("from_agent_id"),
  toAgentId: uuid("to_agent_id"),
  body: jsonb("body").$type<FederationMessageBody>().notNull().default({}),
  /** pending | delivered | failed | received */
  status: text("status").notNull(),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
}, table => ({
  pk: primaryKey({ columns: [table.linkId, table.direction, table.id] }),
  linkStatusIdx: index("federation_messages_link_status_idx").on(table.linkId, table.direction, table.status),
  companyCreatedIdx: index("federation_messages_company_created_idx").on(table.companyId, table.createdAt),
}));

/**
 * Short lessons both sides of a link share: written by a person or an agent on
 * either side, copied to the other side, shown to every agent of the linked
 * project. Only the side that wrote one can take it back.
 */
export const federationLearnings = pgTable("federation_learnings", {
  /** Shared by both sides. */
  id: uuid("id").notNull(),
  companyId: uuid("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  linkId: uuid("link_id").notNull().references(() => federationLinks.id, { onDelete: "cascade" }),
  /** local: written on this side; peer: received from the other side. */
  origin: text("origin").notNull(),
  text: text("text").notNull(),
  authorName: text("author_name").notNull(),
  authorAgentId: uuid("author_agent_id"),
  authorUserId: text("author_user_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  removedAt: timestamp("removed_at", { withTimezone: true }),
}, table => ({
  pk: primaryKey({ columns: [table.linkId, table.id] }),
  linkCreatedIdx: index("federation_learnings_link_created_idx").on(table.linkId, table.createdAt),
}));
