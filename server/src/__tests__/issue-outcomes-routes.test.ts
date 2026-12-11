import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { agents, approvals, documents, issueApprovals, issueDocuments, issueWorkProducts, issues } from "@paperclipai/db";
import { issueRoutes } from "../routes/issues.js";
import { errorHandler } from "../middleware/index.js";
import { describeEmbeddedPostgres, seedCompanyWithBoardAccess, useEmbeddedPostgres, type BoardActor } from "./helpers/route-test-harness.js";

describeEmbeddedPostgres("issue outcome summaries route", () => {
  const ctx = useEmbeddedPostgres("paperclip-issue-outcomes-routes-");
  const oldPrivacy = process.env.PAPERCLIP_ISSUE_PRIVACY_MODE;
  beforeAll(() => { process.env.PAPERCLIP_ISSUE_PRIVACY_MODE = "enforce"; });
  afterAll(() => {
    if (oldPrivacy === undefined) delete process.env.PAPERCLIP_ISSUE_PRIVACY_MODE;
    else process.env.PAPERCLIP_ISSUE_PRIVACY_MODE = oldPrivacy;
  });

  async function withOutput(companyId: string, issueId: string) {
    const [doc] = await ctx.db.insert(documents).values({ companyId, title: "Draft", latestBody: "text" }).returning();
    await ctx.db.insert(issueDocuments).values({ companyId, issueId, documentId: doc!.id, key: "draft" });
    await ctx.db.insert(issueWorkProducts).values({ companyId, issueId, type: "pull_request", provider: "github", title: "PR", status: "active" });
  }

  async function fixture() {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Outcomes");
    const rows = await ctx.db.insert(issues).values([
      { companyId: company.companyId, title: "First", status: "done" },
      { companyId: company.companyId, title: "Second", status: "done" },
    ]).returning();
    for (const row of rows) await withOutput(company.companyId, row.id);
    return { ...company, actor: { ...company.actor, source: "session" as const }, rows };
  }
  function app(actor: BoardActor | Express.Request["actor"]) {
    const result = express();
    result.use(express.json());
    result.use((req, _res, next) => { req.actor = actor as Express.Request["actor"]; next(); });
    result.use("/api", issueRoutes(ctx.db, {} as never));
    result.use(errorHandler);
    return result;
  }
  const url = (companyId: string) => `/api/companies/${companyId}/issues/outcomes`;

  it("returns outcomes for readable issues only, without revealing the rest", async () => {
    const f = await fixture();
    const foreign = await fixture();
    const hidden = f.rows[1]!;
    await ctx.db.update(issues).set({ hiddenAt: new Date() }).where(eq(issues.id, hidden.id));
    const privateId = randomUUID();
    await ctx.db.insert(issues).values({ id: privateId, companyId: f.companyId, title: "Private", visibility: "private", privacyRootIssueId: privateId, responsibleUserId: "someone-else", createdByUserId: "someone-else" });
    await withOutput(f.companyId, privateId);
    const ids = [f.rows[0]!.id, hidden.id, privateId, foreign.rows[0]!.id, randomUUID()];
    const res = await request(app(f.actor)).get(url(f.companyId)).query({ ids: ids.join(",") }).expect(200);
    expect(res.body).toEqual([{
      issueId: f.rows[0]!.id,
      documents: 1,
      attachments: { images: 0, videos: 0, pdfs: 0, other: 0 },
      workProducts: { pull_request: 1 },
      changes: null,
      pendingApprovalIds: [],
    }]);
    await request(app(f.actor)).get(url(foreign.companyId)).query({ ids: foreign.rows[0]!.id }).expect(403);
  });

  it("shows board users the pending approvals of readable issues, never agents", async () => {
    const f = await fixture();
    const [approval] = await ctx.db.insert(approvals).values({ companyId: f.companyId, type: "request_board_approval", status: "pending", payload: {} }).returning();
    await ctx.db.insert(issueApprovals).values({ companyId: f.companyId, issueId: f.rows[0]!.id, approvalId: approval!.id });
    const board = await request(app(f.actor)).get(url(f.companyId)).query({ ids: f.rows[0]!.id }).expect(200);
    expect(board.body[0].pendingApprovalIds).toEqual([approval!.id]);

    const [agent] = await ctx.db.insert(agents).values({ companyId: f.companyId, name: "Peer", role: "engineer", adapterType: "process" }).returning();
    const agentActor: Express.Request["actor"] = { type: "agent", agentId: agent!.id, companyId: f.companyId, source: "agent_key" };
    const asAgent = await request(app(agentActor)).get(url(f.companyId)).query({ ids: f.rows[0]!.id }).expect(200);
    expect(asAgent.body[0].pendingApprovalIds).toEqual([]);
  });

  it("accepts a whole board of up to 200 ids in one request", async () => {
    const f = await fixture();
    const ids = [f.rows[0]!.id, ...Array.from({ length: 198 }, () => randomUUID()), f.rows[1]!.id];
    const res = await request(app(f.actor)).get(url(f.companyId)).query({ ids: ids.join(",") }).expect(200);
    expect(res.body.map((row: { issueId: string }) => row.issueId)).toEqual([f.rows[0]!.id, f.rows[1]!.id]);
    const tooMany = [...ids, randomUUID()];
    await request(app(f.actor)).get(url(f.companyId)).query({ ids: tooMany.join(",") }).expect(400);
  });

  it("rejects malformed id lists", async () => {
    const f = await fixture();
    await request(app(f.actor)).get(url(f.companyId)).query({ ids: "not-a-uuid" }).expect(400);
    await request(app(f.actor)).get(url(f.companyId)).expect(400);
  });

  it("permits ordinary same-company agents and rejects task-bridge keys", async () => {
    const f = await fixture();
    const [agent] = await ctx.db.insert(agents).values({ companyId: f.companyId, name: "Reader", role: "engineer", adapterType: "process" }).returning();
    const actor: Express.Request["actor"] = { type: "agent", agentId: agent!.id, companyId: f.companyId, source: "agent_key" };
    const res = await request(app(actor)).get(url(f.companyId)).query({ ids: f.rows[0]!.id }).expect(200);
    expect(res.body).toHaveLength(1);
    await request(app({ ...actor, keyScope: { kind: "task_bridge", issueId: f.rows[0]!.id } } as Express.Request["actor"]))
      .get(url(f.companyId)).query({ ids: f.rows[0]!.id }).expect(403);
  });
});
