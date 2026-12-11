import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { activityLog, agents, companies, createDb, inboxDismissals, issues } from "@paperclipai/db";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";
import { errorHandler } from "../middleware/index.js";
import { agentUpdateRoutes } from "../routes/agent-updates.js";
import { inboxDismissalRoutes } from "../routes/inbox-dismissals.js";
import { agentUpdatesService } from "../services/agent-updates.js";
import { resolveExternalTestDatabaseUrl } from "./helpers/external-test-database.js";

const externalUrl = resolveExternalTestDatabaseUrl("PAPERCLIP_ATTENTION_TEST_DATABASE_URL");
const embeddedPostgresSupport = externalUrl ? { supported: true, reason: undefined } : await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

// Agents report results and problems with a messageKind on their comment
// (G2). The inbox shows the latest one per task, without counting it as
// something the person has to decide.
describeEmbeddedPostgres("agent updates in the inbox", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    if (!externalUrl) tempDb = await startEmbeddedPostgresTestDatabase("paperclip-agent-updates-");
    db = createDb(externalUrl ?? tempDb!.connectionString);
    if (externalUrl) await db.execute(sql`TRUNCATE TABLE companies CASCADE`);
  }, 20_000);

  afterEach(async () => {
    await db.delete(inboxDismissals);
    await db.delete(activityLog);
    await db.delete(issues);
    await db.delete(agents);
    await db.delete(companies);
  });

  afterAll(async () => {
    await db?.$client.end({ timeout: 1 });
    await tempDb?.cleanup();
  });

  const now = new Date("2026-12-11T12:00:00Z");

  async function fixture() {
    const companyId = randomUUID();
    const agentId = randomUUID();
    const doneIssue = randomUUID();
    const openIssue = randomUUID();
    const closedProblemIssue = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Lab", issuePrefix: "LAB" });
    await db.insert(agents).values({ id: agentId, companyId, name: "Paul", role: "engineer" });
    await db.insert(issues).values([
      { id: doneIssue, companyId, title: "Monthly invoices", status: "done", identifier: "LAB-1" },
      { id: openIssue, companyId, title: "Post schedule", status: "todo", identifier: "LAB-2" },
      { id: closedProblemIssue, companyId, title: "Old trouble", status: "cancelled", identifier: "LAB-3" },
    ]);
    const log = (issueId: string, messageKind: string | null, minutesAgo: number, body: string) => ({
      id: randomUUID(),
      companyId,
      actorType: "agent",
      actorId: agentId,
      agentId,
      action: "issue.comment_added",
      entityType: "issue",
      entityId: issueId,
      details: { commentId: randomUUID(), bodySnippet: body, ...(messageKind ? { messageKind } : {}) },
      createdAt: new Date(now.getTime() - minutesAgo * 60_000),
    });
    const rows = [
      log(doneIssue, "result", 30, "All 12 invoices booked."),
      log(openIssue, "problem", 50, "First problem"),
      log(openIssue, "problem", 10, "Login to the scheduler fails."),
      log(openIssue, "status", 5, "Still working"),
      log(openIssue, null, 4, "Plain comment"),
      log(closedProblemIssue, "problem", 20, "No longer relevant"),
      log(doneIssue, "result", 60 * 24 * 8, "Too old to show"),
    ];
    await db.insert(activityLog).values(rows);
    return { companyId, agentId, doneIssue, openIssue, rows };
  }

  it("lists the latest result or problem per task, newest first", async () => {
    const { companyId, doneIssue, openIssue } = await fixture();
    const updates = await agentUpdatesService(db).list(companyId, "local-board", { now });

    expect(updates.map((update) => [update.issueId, update.kind, update.excerpt])).toEqual([
      [openIssue, "problem", "Login to the scheduler fails."],
      [doneIssue, "result", "All 12 invoices booked."],
    ]);
    expect(updates[0]).toMatchObject({
      key: `update:${openIssue}`,
      identifier: "LAB-2",
      title: "Post schedule",
      agentName: "Paul",
      count: 2,
    });
  });

  it("hides a dismissed update until the agent reports again", async () => {
    const { companyId, openIssue, agentId } = await fixture();
    const svc = agentUpdatesService(db);
    const [first] = await svc.list(companyId, "local-board", { now });

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.actor = { type: "board", source: "local_implicit", userId: "local-board", companyIds: [companyId], isInstanceAdmin: true };
      next();
    });
    app.use("/api", inboxDismissalRoutes(db));
    app.use("/api", agentUpdateRoutes(db));
    app.use(errorHandler);

    await request(app)
      .post(`/api/companies/${companyId}/inbox-dismissals`)
      .send({ itemKey: first!.key, fingerprint: first!.fingerprint })
      .expect(201);

    const afterDismiss = await request(app).get(`/api/companies/${companyId}/agent-updates`).expect(200);
    expect(afterDismiss.body.map((update: { issueId: string }) => update.issueId)).not.toContain(openIssue);

    await db.insert(activityLog).values({
      companyId, actorType: "agent", actorId: agentId, agentId, action: "issue.comment_added",
      entityType: "issue", entityId: openIssue,
      details: { commentId: randomUUID(), bodySnippet: "Fixed, but needs a new password.", messageKind: "problem" },
      createdAt: new Date(now.getTime() - 60_000),
    });
    const again = await svc.list(companyId, "local-board", { now });
    expect(again[0]).toMatchObject({ issueId: openIssue, excerpt: "Fixed, but needs a new password." });
  });
});
