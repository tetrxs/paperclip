import { and, eq, inArray, isNull } from "drizzle-orm";
import { agents, authUsers, issueAttachments, issueComments, issues as issueRows, type Db } from "@paperclipai/db";
import type { FederationHost } from "../modules/federation/index.js";
import { agentAppearanceSchema } from "@paperclipai/shared";
import { logger } from "../middleware/logger.js";
import { createLocalEncryptedCipher } from "../secrets/local-encrypted-provider.js";
import { getStorageService } from "../storage/index.js";
import type { StorageService } from "../storage/types.js";
import { logActivity } from "./activity-log.js";
import { createAgentLifecycle, createFederatedAgentInTransaction, updateFederatedAgentLook } from "./agent-lifecycle.js";
import { DELIVERY_QUEUES, notifyDeliveryWork } from "./delivery-work-notifications.js";
import { issueService } from "./issues.js";

const ATTACHMENT_LINK = /\/api\/attachments\/([0-9a-f-]{36})\/content/g;
const POST_TIMEOUT_MS = 60_000;
const PROBE_TIMEOUT_MS = 5_000;

type Wakeup = (agentId: string, options: Record<string, unknown>) => Promise<unknown>;

async function readAll(stream: NodeJS.ReadableStream, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    if (size > limit) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

/**
 * The federation module's view of this server: issues, comments, files,
 * stand-in agents and wakes, all through Paperclip's own services so every
 * write is logged and publishes its usual events.
 */
/** Title of a partner's agent that has none of its own. */
const PARTNER_AGENT_TITLE = "Partner agent";

export function createFederationHost(db: Db, deps: {
  wakeup: Wakeup;
  storage?: () => StorageService;
  post?: FederationHost["post"];
  probe?: FederationHost["probe"];
  now?: () => Date;
  /** Fetch loops for links behind a firewall follow changes through this. */
  linksChanged?: () => void;
  /** Largest file read back from storage, in bytes. */
  maxFileBytes?: number;
}): FederationHost {
  const issues = issueService(db);
  const storage = deps.storage ?? getStorageService;
  const maxFileBytes = deps.maxFileBytes ?? 25 * 1024 * 1024;

  return {
    now: deps.now ?? (() => new Date()),

    post: deps.post ?? (async (url, body, headers) => {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(POST_TIMEOUT_MS),
      });
      const text = await response.text();
      let json: unknown = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        json = { error: text.slice(0, 200) };
      }
      return { status: response.status, json };
    }),

    probe: deps.probe ?? (async (url) => {
      try {
        const response = await fetch(`${url}/api/federation/v1/hello`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
          redirect: "error",
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        });
        const json = (await response.json().catch(() => null)) as { paperclip?: string } | null;
        return response.ok && json?.paperclip === "federation-v1";
      } catch {
        return false;
      }
    }),

    linksChanged() {
      deps.linksChanged?.();
    },

    seal(secret) {
      return JSON.stringify(createLocalEncryptedCipher("write").encrypt(secret));
    },
    unseal(sealed) {
      return createLocalEncryptedCipher("read").decrypt(JSON.parse(sealed));
    },

    async readIssue(issueId) {
      const issue = await issues.getById(issueId).catch(() => null);
      if (!issue) return null;
      return {
        id: issue.id,
        companyId: issue.companyId,
        projectId: issue.projectId ?? null,
        identifier: issue.identifier ?? null,
        title: issue.title,
        status: issue.status,
        assigneeAgentId: issue.assigneeAgentId ?? null,
        originKind: issue.originKind ?? "manual",
        conversationAgentId: issue.conversationAgentId ?? null,
        conversationUserId: issue.conversationUserId ?? null,
      };
    },

    async workingIssues(input) {
      const rows = await db.select().from(issueRows).where(and(
        eq(issueRows.companyId, input.companyId),
        eq(issueRows.projectId, input.projectId),
        eq(issueRows.assigneeAgentId, input.agentId),
        eq(issueRows.status, "in_progress"),
        isNull(issueRows.hiddenAt),
      ));
      return rows.filter((row) => row.originKind !== "federation").map((row) => ({
        id: row.id, companyId: row.companyId, projectId: row.projectId ?? null, identifier: row.identifier ?? null,
        title: row.title, status: row.status, assigneeAgentId: row.assigneeAgentId ?? null, originKind: row.originKind ?? "manual",
      }));
    },

    async readComment(commentId) {
      const [comment] = await db.select().from(issueComments).where(eq(issueComments.id, commentId));
      if (!comment) return null;
      const attached = await db.select({ id: issueAttachments.id }).from(issueAttachments)
        .where(eq(issueAttachments.issueCommentId, comment.id));
      const linked = [...comment.body.matchAll(ATTACHMENT_LINK)].map((match) => match[1]!);
      const linkedInIssue = linked.length === 0 ? [] : await db.select({ id: issueAttachments.id }).from(issueAttachments)
        .where(and(inArray(issueAttachments.id, linked), eq(issueAttachments.companyId, comment.companyId)));
      const attachmentIds = [...new Set([...attached, ...linkedInIssue].map((row) => row.id))];
      const [person] = comment.authorUserId
        ? await db.select({ name: authUsers.name }).from(authUsers).where(eq(authUsers.id, comment.authorUserId))
        : [];
      return {
        id: comment.id,
        issueId: comment.issueId,
        body: comment.body,
        authorAgentId: comment.authorAgentId ?? null,
        authorUserId: comment.authorUserId ?? null,
        attachmentIds,
        authorUserName: person?.name ?? null,
        system: comment.presentation?.kind === "system_notice" || (!comment.authorAgentId && !comment.authorUserId),
      };
    },

    async createIssue(input) {
      const issue = await issues.create(input.companyId, {
        title: input.title,
        description: input.description,
        projectId: input.projectId,
        assigneeAgentId: input.assigneeAgentId,
        createdByAgentId: input.createdByAgentId,
        status: "todo",
        originKind: "federation",
      });
      await logActivity(db, {
        companyId: input.companyId, actorType: "agent", actorId: input.createdByAgentId, agentId: input.createdByAgentId,
        action: "issue.created", entityType: "issue", entityId: issue.id,
        details: { title: issue.title, identifier: issue.identifier, source: "federation" },
      });
      return {
        id: issue.id,
        companyId: issue.companyId,
        projectId: issue.projectId ?? null,
        identifier: issue.identifier ?? null,
        title: issue.title,
        status: issue.status,
        assigneeAgentId: issue.assigneeAgentId ?? null,
        originKind: issue.originKind ?? "manual",
      };
    },

    async addComment(input) {
      // Files arrive as issue attachments linked in the body: Paperclip binds
      // attachments to an agent comment only inside that agent's run.
      // In an agent chat with this stand-in, the answer is a chat reply (no run behind it).
      const comment = await issues.addComment(input.issueId, input.body, { agentId: input.authorAgentId }, { federatedChatReply: true });
      const issue = await issues.getById(input.issueId).catch(() => null);
      await logActivity(db, {
        companyId: input.companyId, actorType: "agent", actorId: input.authorAgentId, agentId: input.authorAgentId,
        action: "issue.comment_added", entityType: "issue", entityId: input.issueId,
        details: { commentId: comment.id, bodySnippet: comment.body.slice(0, 120), identifier: issue?.identifier ?? null, source: "federation" },
      });
      return { id: comment.id };
    },

    async addNotice(input) {
      const comment = await issues.addComment(input.issueId, input.body, {}, {
        authorType: "system",
        presentation: { kind: "system_notice", tone: "warning", title: input.title, density: "compact", detailsDefaultOpen: true },
      });
      return { id: comment.id };
    },

    async reopenIssue(input) {
      const issue = await issues.getById(input.issueId).catch(() => null);
      if (!issue || issue.companyId !== input.companyId || (issue.status !== "done" && issue.status !== "cancelled")) return;
      await issues.update(issue.id, { status: "todo" });
      await logActivity(db, {
        companyId: input.companyId, actorType: "system", actorId: "federation",
        action: "issue.updated", entityType: "issue", entityId: issue.id,
        details: { status: "todo", _previous: { status: issue.status }, reason: "partner_message", source: "federation" },
      });
    },

    async wakeAgent(input) {
      await deps.wakeup(input.agentId, {
        source: "automation",
        triggerDetail: "system",
        reason: "issue_commented",
        payload: { issueId: input.issueId, commentId: input.commentId, mutation: "comment" },
        requestedByActorType: "system",
        requestedByActorId: "federation",
        contextSnapshot: {
          issueId: input.issueId, taskId: input.issueId, sourceCommentId: input.commentId,
          wakeReason: "issue_commented", source: "federation",
        },
      });
    },

    async readAttachment(companyId, attachmentId) {
      const attachment = await issues.getAttachmentById(attachmentId);
      if (!attachment || attachment.companyId !== companyId) return null;
      if (attachment.byteSize > maxFileBytes) return null;
      const object = await storage().getObject(companyId, attachment.objectKey);
      const bytes = await readAll(object.stream, maxFileBytes);
      if (!bytes) return null;
      return { name: attachment.originalFilename ?? "datei", contentType: attachment.contentType, bytes };
    },

    async storeAttachment(input) {
      const stored = await storage().putFile({
        companyId: input.companyId,
        namespace: `issues/${input.issueId}`,
        originalFilename: input.file.name,
        contentType: input.file.contentType,
        body: input.file.bytes,
      });
      const attachment = await issues.createAttachment({
        issueId: input.issueId,
        provider: stored.provider,
        objectKey: stored.objectKey,
        contentType: stored.contentType,
        byteSize: stored.byteSize,
        sha256: stored.sha256,
        originalFilename: stored.originalFilename,
        createdByAgentId: input.agentId,
      });
      await logActivity(db, {
        companyId: input.companyId, actorType: "agent", actorId: input.agentId, agentId: input.agentId,
        action: "issue.attachment_added", entityType: "issue", entityId: input.issueId,
        details: { attachmentId: attachment.id, originalFilename: attachment.originalFilename, source: "federation" },
      });
      return attachment.id;
    },

    async hireStandIn(input) {
      const agent = await db.transaction((tx) => createFederatedAgentInTransaction(tx as unknown as Db, {
        companyId: input.companyId,
        name: input.name,
        title: input.title ?? PARTNER_AGENT_TITLE,
        icon: input.icon,
        adapterConfig: { linkId: input.linkId, remoteAgentId: input.remoteAgentId, remoteName: input.remoteName, partnerName: input.partnerName },
        createdByUserId: null,
      }));
      await this.refreshStandIn(agent.id, input);
      return agent.id;
    },

    async refreshStandIn(agentId, look) {
      const [row] = await db.select({ adapterConfig: agents.adapterConfig }).from(agents)
        .where(and(eq(agents.id, agentId), eq(agents.adapterType, "federated")));
      if (!row) return;
      // Whatever the partner sends is checked like any appearance; anything else falls back to the default look.
      const appearance = agentAppearanceSchema.safeParse(look.appearance);
      await updateFederatedAgentLook(db, agentId, {
        title: look.title?.slice(0, 120) || PARTNER_AGENT_TITLE,
        capabilities: look.description?.slice(0, 280) || null,
        appearance: appearance.success && !appearance.data.customAvatarAssetId ? appearance.data : null,
        adapterConfig: { ...(row.adapterConfig ?? {}), remoteName: look.remoteName, partnerName: look.partnerName },
      });
    },

    async renameStandIn(agentId, name) {
      await db.update(agents).set({ name, updatedAt: new Date() })
        .where(and(eq(agents.id, agentId), eq(agents.adapterType, "federated")));
    },

    async retireStandIn(agentId) {
      await createAgentLifecycle(db).terminateAgent(agentId);
    },

    async logActivity(input) {
      await logActivity(db, {
        companyId: input.companyId,
        actorType: input.actorUserId ? "user" : "system",
        actorId: input.actorUserId ?? "federation",
        action: input.action,
        entityType: "federation_link",
        entityId: input.entityId,
        details: input.details,
      });
    },

    notifyOutbox() {
      // Work signals are registered in a transaction and fire on commit.
      void db.transaction((tx) => notifyDeliveryWork(tx, DELIVERY_QUEUES.federation)).catch((error) =>
        logger.warn({ err: error }, "federation outbox notification failed"));
    },

    log(level, message, fields) {
      logger[level](fields, message);
    },
  };
}
