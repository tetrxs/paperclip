import { randomUUID } from "node:crypto";
import express from "express";
import { eq } from "drizzle-orm";
import request from "supertest";
import { expect, it } from "vitest";
import {
  agents,
  approvals,
  chatEndpoints,
  chatExternalPrincipals,
  chatIdentityLinks,
  companies,
  companySecretBindings,
  issues,
  toolApplications,
  toolConnections,
} from "@paperclipai/db";
import { createBoardNotify } from "../modules/board-notify/index.js";
import { createBoardNotifyStore } from "../modules/board-notify/adapters/postgres.js";
import { notificationPreferenceRoutes } from "../routes/notification-preferences.js";
import { secretService } from "../services/secrets.js";
import { errorHandler } from "../middleware/index.js";
import { describeEmbeddedPostgres, seedCompanyWithBoardAccess, useEmbeddedPostgres, type BoardActor } from "./helpers/route-test-harness.js";

describeEmbeddedPostgres("board notifications", () => {
  const ctx = useEmbeddedPostgres("paperclip-board-notify-");

  async function seedDiscord(companyId: string, userId: string, endpointStatus = "active") {
    const [agent] = await ctx.db.insert(agents).values({ companyId, name: "Mia", role: "engineer", adapterType: "process" }).returning();
    const applicationId = randomUUID();
    const connectionId = randomUUID();
    const endpointId = randomUUID();
    const secret = await secretService(ctx.db).create(companyId, { name: "Discord bot token", key: `discord_${endpointId.slice(0, 8)}`, provider: "local_encrypted", value: "bot-token-123" });
    await ctx.db.insert(toolApplications).values({ id: applicationId, companyId, applicationKey: `chat:discord:${endpointId}`, name: "Discord", type: "chat", status: "active" });
    await ctx.db.insert(toolConnections).values({
      id: connectionId, companyId, applicationId, uid: endpointId, name: "Discord", connectionPurpose: "channel", transport: "chat_sdk", status: "active",
      credentialSecretRefs: [{ secretId: secret.id, configPath: "credentials.botToken", versionSelector: "latest" }],
    });
    await ctx.db.insert(companySecretBindings).values({ companyId, secretId: secret.id, targetType: "tool_connection", targetId: connectionId, configPath: "credentials.botToken" });
    await ctx.db.insert(chatEndpoints).values({ id: endpointId, companyId, connectionId, provider: "discord", publicId: randomUUID(), assignedAgentId: agent!.id, status: endpointStatus as "active" });
    const [principal] = await ctx.db.insert(chatExternalPrincipals).values({ companyId, provider: "discord", providerAccountId: "guild-1", externalId: "discord-user-42", handle: "vincent" }).returning();
    await ctx.db.insert(chatIdentityLinks).values({ companyId, endpointId, principalId: principal!.id, paperclipUserId: userId, status: "linked" });
    return { endpointId, agentId: agent!.id };
  }

  function app(actor: BoardActor) {
    const result = express();
    result.use(express.json());
    result.use((req, _res, next) => { req.actor = actor as Express.Request["actor"]; next(); });
    result.use("/api", notificationPreferenceRoutes(ctx.db));
    result.use(errorHandler);
    return result;
  }

  it("finds the linked Discord account and the bot token, and keeps switches per person", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Notify");
    const store = createBoardNotifyStore(ctx.db);
    expect(await store.resolveTarget(company.companyId, company.userId)).toBeNull();

    const { endpointId } = await seedDiscord(company.companyId, company.userId);
    expect(await store.resolveTarget(company.companyId, company.userId)).toEqual({ channel: "discord_dm", endpointId, externalUserId: "discord-user-42", handle: "vincent" });
    expect(await store.botToken(endpointId)).toBe("bot-token-123");
    expect(await store.resolveTarget(company.companyId, "someone-else")).toBeNull();

    expect(await store.readPreferences(company.companyId, company.userId)).toEqual({ approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true });
    await store.writePreferences(company.companyId, company.userId, { issue_done: false });
    await store.writePreferences(company.companyId, company.userId, { run_failed: false });
    expect(await store.readPreferences(company.companyId, company.userId)).toEqual({ approval_needed: true, issue_blocked: true, issue_done: false, run_failed: false });
  });

  it("ignores a paused bot", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Paused");
    await seedDiscord(company.companyId, company.userId, "paused");
    expect(await createBoardNotifyStore(ctx.db).resolveTarget(company.companyId, company.userId)).toBeNull();
  });

  it("sends a new approval to the company's responsible person with the task and a link", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Approvals");
    const { agentId } = await seedDiscord(company.companyId, company.userId);
    await ctx.db.update(companies).set({ defaultResponsibleUserId: company.userId }).where(eq(companies.id, company.companyId));
    const [issue] = await ctx.db.insert(issues).values({ companyId: company.companyId, title: "Friday post", status: "in_review", assigneeAgentId: agentId, identifier: "NOT-7", issueNumber: 7 }).returning();
    const [approval] = await ctx.db.insert(approvals).values({ companyId: company.companyId, type: "request_board_approval", status: "pending", payload: { title: "Publish it?" } }).returning();
    const sent: { target: unknown; text: string }[] = [];
    const notify = createBoardNotify(ctx.db, { baseUrl: "https://pc.example.com", log: () => {} }, { send: async (target, text) => { sent.push({ target, text }); } });
    await notify.onDomainEvent({ eventType: "approval.created", companyId: company.companyId, entityId: approval!.id, entityType: "approval", actorType: "agent", actorId: agentId, payload: { issueIds: [issue!.id] } });
    const [{ issuePrefix }] = await ctx.db.select({ issuePrefix: companies.issuePrefix }).from(companies).where(eq(companies.id, company.companyId)) as [{ issuePrefix: string }];
    expect(sent).toHaveLength(1);
    expect(sent[0]!.text).toBe(`Approval needed: Publish it?\nNOT-7 Friday post\nhttps://pc.example.com/${issuePrefix}/approvals/${approval!.id}`);
  });

  it("lets a board user read and switch their own notifications", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Settings");
    const actor = { ...company.actor, source: "session" as const };
    const url = `/api/companies/${company.companyId}/notification-preferences/me`;
    const empty = await request(app(actor)).get(url).expect(200);
    expect(empty.body).toEqual({
      preferences: { approval_needed: true, issue_blocked: true, issue_done: true, run_failed: true },
      delivery: { channel: "discord_dm", linked: false, handle: null },
    });
    await seedDiscord(company.companyId, company.userId);
    const updated = await request(app(actor)).put(url).send({ issue_done: false }).expect(200);
    expect(updated.body.preferences.issue_done).toBe(false);
    expect(updated.body.delivery).toEqual({ channel: "discord_dm", linked: true, handle: "vincent" });
    await request(app(actor)).put(url).send({ issue_done: "no" }).expect(400);
    await request(app(actor)).put(url).send({ unknown: true }).expect(400);
    const other = await seedCompanyWithBoardAccess(ctx.db, "Other");
    await request(app(actor)).get(`/api/companies/${other.companyId}/notification-preferences/me`).expect(403);
  });
});
