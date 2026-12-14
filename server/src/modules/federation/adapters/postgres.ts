import { and, asc, desc, eq, gte, inArray, isNull, like, lte, min, ne, or, sql } from "drizzle-orm";
import {
  agents,
  companies,
  federationConversations,
  federationLearnings,
  federationLinks,
  federationMessages,
  projects,
  type Db,
} from "@paperclipai/db";
import type {
  FederationConversation,
  FederationLearning,
  FederationLink,
  FederationMessage,
  FederationStore,
  LocalAgent,
  StandIn,
} from "../application/ports.js";

type LinkRow = typeof federationLinks.$inferSelect;
type MessageRow = typeof federationMessages.$inferSelect;
type ConversationRow = typeof federationConversations.$inferSelect;

const toLink = (row: LinkRow): FederationLink => ({ ...row, status: row.status as FederationLink["status"] });
const toMessage = (row: MessageRow): FederationMessage => ({
  ...row,
  direction: row.direction as FederationMessage["direction"],
  kind: row.kind as FederationMessage["kind"],
});
const toConversation = (row: ConversationRow): FederationConversation => ({
  id: row.id,
  companyId: row.companyId,
  linkId: row.linkId,
  issueId: row.issueId,
  localAgentId: row.localAgentId,
  remoteAgentId: row.remoteAgentId,
  hops: row.hops,
  pausedAt: row.pausedAt,
});

type LearningRow = typeof federationLearnings.$inferSelect;
const toLearning = (row: LearningRow): FederationLearning => ({ ...row, origin: row.origin as FederationLearning["origin"] });

const agentColumns = {
  id: agents.id,
  companyId: agents.companyId,
  name: agents.name,
  title: agents.title,
  role: agents.role,
  icon: agents.icon,
  status: agents.status,
  adapterType: agents.adapterType,
  appearance: agents.appearance,
  capabilities: agents.capabilities,
};

export function createPostgresFederationStore(db: Db): FederationStore {
  return {
    async createLink(row) {
      const [created] = await db.insert(federationLinks).values(row).returning();
      return toLink(created);
    },
    async getLink(id) {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const [row] = await db.select().from(federationLinks).where(eq(federationLinks.id, id)).limit(1);
      return row ? toLink(row) : null;
    },
    async getLinkByInviteHash(hash) {
      const [row] = await db.select().from(federationLinks).where(eq(federationLinks.inviteSecretHash, hash)).limit(1);
      return row ? toLink(row) : null;
    },
    async listLinks(companyId, projectId) {
      const rows = await db
        .select()
        .from(federationLinks)
        .where(projectId ? and(eq(federationLinks.companyId, companyId), eq(federationLinks.projectId, projectId)) : eq(federationLinks.companyId, companyId))
        .orderBy(asc(federationLinks.createdAt));
      return rows.map(toLink);
    },
    async updateLink(id, patch) {
      const { id: _id, companyId: _c, createdAt: _ca, ...rest } = patch;
      const [row] = await db.update(federationLinks).set({ ...rest, updatedAt: new Date() }).where(eq(federationLinks.id, id)).returning();
      return row ? toLink(row) : null;
    },

    async getConversation(linkId, id) {
      const [row] = await db.select().from(federationConversations)
        .where(and(eq(federationConversations.linkId, linkId), eq(federationConversations.id, id))).limit(1);
      return row ? toConversation(row) : null;
    },
    async findConversationByIssue(linkId, issueId) {
      const [row] = await db
        .select()
        .from(federationConversations)
        .where(and(eq(federationConversations.linkId, linkId), eq(federationConversations.issueId, issueId)))
        .orderBy(desc(federationConversations.updatedAt))
        .limit(1);
      return row ? toConversation(row) : null;
    },
    async conversationsForIssue(companyId, issueId) {
      const rows = await db
        .select()
        .from(federationConversations)
        .where(and(eq(federationConversations.companyId, companyId), eq(federationConversations.issueId, issueId)));
      return rows.map(toConversation);
    },
    async lastMessageDirection(linkId, conversationId) {
      const [row] = await db.select({ direction: federationMessages.direction }).from(federationMessages)
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.conversationId, conversationId), eq(federationMessages.kind, "message")))
        .orderBy(desc(federationMessages.createdAt))
        .limit(1);
      return row ? (row.direction as "in" | "out") : null;
    },
    async createConversation(row) {
      const [created] = await db.insert(federationConversations).values(row).onConflictDoNothing().returning();
      if (created) return toConversation(created);
      const [existing] = await db.select().from(federationConversations)
        .where(and(eq(federationConversations.linkId, row.linkId), eq(federationConversations.id, row.id))).limit(1);
      return toConversation(existing);
    },
    async updateConversation(linkId, id, patch) {
      await db.update(federationConversations).set({ ...patch, updatedAt: new Date() })
        .where(and(eq(federationConversations.linkId, linkId), eq(federationConversations.id, id)));
    },

    async insertLearning(row) {
      const inserted = await db.insert(federationLearnings).values(row).onConflictDoNothing().returning({ id: federationLearnings.id });
      return inserted.length > 0;
    },
    async listLearnings(linkIds, limit) {
      if (linkIds.length === 0) return [];
      const rows = await db.select().from(federationLearnings)
        .where(and(inArray(federationLearnings.linkId, linkIds), isNull(federationLearnings.removedAt)))
        .orderBy(desc(federationLearnings.createdAt)).limit(limit);
      return rows.map(toLearning);
    },
    async getLearning(linkId, id) {
      const [row] = await db.select().from(federationLearnings).where(and(eq(federationLearnings.linkId, linkId), eq(federationLearnings.id, id)));
      return row ? toLearning(row) : null;
    },
    async removeLearning(linkId, id, at) {
      await db.update(federationLearnings).set({ removedAt: at })
        .where(and(eq(federationLearnings.linkId, linkId), eq(federationLearnings.id, id), isNull(federationLearnings.removedAt)));
    },
    async countLearnings(linkId) {
      const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(federationLearnings)
        .where(and(eq(federationLearnings.linkId, linkId), isNull(federationLearnings.removedAt)));
      return row?.n ?? 0;
    },
    async insertMessage(row) {
      const inserted = await db.insert(federationMessages).values(row).onConflictDoNothing().returning({ id: federationMessages.id });
      return inserted.length > 0;
    },
    async dueOutgoing(linkId, now, limit) {
      const rows = await db
        .select()
        .from(federationMessages)
        .where(and(
          eq(federationMessages.linkId, linkId),
          eq(federationMessages.direction, "out"),
          eq(federationMessages.status, "pending"),
          or(isNull(federationMessages.nextAttemptAt), lte(federationMessages.nextAttemptAt, now)),
        ))
        .orderBy(asc(federationMessages.createdAt))
        .limit(limit);
      return rows.map(toMessage);
    },
    async pendingOutgoing(linkId, limit) {
      const rows = await db
        .select()
        .from(federationMessages)
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "out"), eq(federationMessages.status, "pending")))
        .orderBy(asc(federationMessages.createdAt))
        .limit(limit);
      return rows.map(toMessage);
    },
    async markDelivered(linkId, ids, now) {
      if (ids.length === 0) return;
      await db.update(federationMessages).set({ status: "delivered", deliveredAt: now, nextAttemptAt: null, lastError: null })
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "out"), inArray(federationMessages.id, ids)));
    },
    async forgetIncoming(linkId, id) {
      await db.delete(federationMessages)
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "in"), eq(federationMessages.id, id)));
    },
    async markRetry(linkId, ids, error, nextAttemptAt) {
      if (ids.length === 0) return;
      await db
        .update(federationMessages)
        .set({ attempts: sql`${federationMessages.attempts} + 1`, lastError: error.slice(0, 500), nextAttemptAt })
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "out"), inArray(federationMessages.id, ids)));
    },
    async countMessagesSince(linkId, direction, since) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(federationMessages)
        .where(and(
          eq(federationMessages.linkId, linkId),
          eq(federationMessages.direction, direction),
          eq(federationMessages.kind, "message"),
          gte(federationMessages.createdAt, since),
        ));
      return row?.count ?? 0;
    },
    async recentMessages(linkId, limit) {
      const rows = await db
        .select()
        .from(federationMessages)
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.kind, "message")))
        .orderBy(desc(federationMessages.createdAt))
        .limit(limit);
      return rows.map(toMessage);
    },
    async pendingLinks() {
      const rows = await db
        .select({ linkId: federationMessages.linkId, nextAttemptAt: min(federationMessages.nextAttemptAt) })
        .from(federationMessages)
        .innerJoin(federationLinks, eq(federationLinks.id, federationMessages.linkId))
        .where(and(eq(federationMessages.direction, "out"), eq(federationMessages.status, "pending"), ne(federationLinks.reachability, "peer_pulls")))
        .groupBy(federationMessages.linkId);
      return rows.map((r) => ({ linkId: r.linkId, nextAttemptAt: r.nextAttemptAt ? new Date(r.nextAttemptAt) : null }));
    },
    async markOffered(linkId, ids, nextAttemptAt) {
      if (ids.length === 0) return;
      await db.update(federationMessages)
        .set({ attempts: sql`${federationMessages.attempts} + 1`, nextAttemptAt })
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "out"), inArray(federationMessages.id, ids)));
    },
    async rescheduleOutgoing(linkId, now) {
      await db.update(federationMessages)
        .set({ nextAttemptAt: now })
        .where(and(eq(federationMessages.linkId, linkId), eq(federationMessages.direction, "out"), eq(federationMessages.status, "pending")));
    },
    async listPullingLinks() {
      const rows = await db.select({ id: federationLinks.id }).from(federationLinks)
        .where(and(eq(federationLinks.reachability, "self_pulls"), inArray(federationLinks.status, ["active", "paused"])));
      return rows.map((r) => r.id);
    },

    async listPushingLinks() {
      const rows = await db.select({ id: federationLinks.id }).from(federationLinks)
        .where(and(eq(federationLinks.reachability, "push"), inArray(federationLinks.status, ["active", "paused"])));
      return rows.map((r) => r.id);
    },

    async listRelayedLinks(now) {
      return db.select({ id: federationLinks.id, status: federationLinks.status, selfUrl: federationLinks.selfUrl, localPrivateKeySealed: federationLinks.localPrivateKeySealed })
        .from(federationLinks)
        .where(or(
          and(like(federationLinks.selfUrl, "%/relay/v1/to/%"), inArray(federationLinks.status, ["active", "paused"])),
          and(eq(federationLinks.status, "invited"), gte(federationLinks.inviteExpiresAt, now)),
        ));
    },

    async listStandIns(companyId, linkId) {
      const rows = await db
        .select({ id: agents.id, companyId: agents.companyId, name: agents.name, status: agents.status, adapterConfig: agents.adapterConfig })
        .from(agents)
        .where(and(eq(agents.companyId, companyId), eq(agents.adapterType, "federated")));
      const standIns: StandIn[] = [];
      for (const row of rows) {
        const config = (row.adapterConfig ?? {}) as Record<string, unknown>;
        if (typeof config.linkId !== "string" || typeof config.remoteAgentId !== "string") continue;
        if (linkId && config.linkId !== linkId) continue;
        standIns.push({ id: row.id, companyId: row.companyId, name: row.name, status: row.status, linkId: config.linkId, remoteAgentId: config.remoteAgentId });
      }
      return standIns;
    },
    async getAgents(companyId, ids) {
      if (ids.length === 0) return [];
      const rows = await db.select(agentColumns).from(agents).where(and(eq(agents.companyId, companyId), inArray(agents.id, ids)));
      return rows as LocalAgent[];
    },
    async listCompanyAgents(companyId) {
      const rows = await db.select(agentColumns).from(agents).where(eq(agents.companyId, companyId));
      return rows as LocalAgent[];
    },
    async companyName(companyId) {
      const [row] = await db.select({ name: companies.name }).from(companies).where(eq(companies.id, companyId)).limit(1);
      return row?.name ?? "";
    },
    async project(projectId) {
      const [row] = await db.select({ id: projects.id, companyId: projects.companyId, name: projects.name }).from(projects).where(eq(projects.id, projectId)).limit(1);
      return row ?? null;
    },
  };
}
