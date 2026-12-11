import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { approvals, issueApprovals, issues } from "@paperclipai/db";
import { issueRoutes } from "../routes/issues.js";
import { errorHandler } from "../middleware/index.js";
import { describeEmbeddedPostgres, seedCompanyWithBoardAccess, useEmbeddedPostgres, type BoardActor } from "./helpers/route-test-harness.js";

describeEmbeddedPostgres("issue waiting reasons route", () => {
  const ctx = useEmbeddedPostgres("paperclip-waiting-reasons-routes-");
  const oldPrivacy = process.env.PAPERCLIP_ISSUE_PRIVACY_MODE;
  beforeAll(() => { process.env.PAPERCLIP_ISSUE_PRIVACY_MODE = "enforce"; });
  afterAll(() => {
    if (oldPrivacy === undefined) delete process.env.PAPERCLIP_ISSUE_PRIVACY_MODE;
    else process.env.PAPERCLIP_ISSUE_PRIVACY_MODE = oldPrivacy;
  });

  function app(actor: BoardActor | Express.Request["actor"]) {
    const result = express();
    result.use(express.json());
    result.use((req, _res, next) => { req.actor = actor as Express.Request["actor"]; next(); });
    result.use("/api", issueRoutes(ctx.db, {} as never));
    result.use(errorHandler);
    return result;
  }
  const url = (companyId: string) => `/api/companies/${companyId}/issues/waiting-reasons`;

  it("returns reasons for readable issues only, with approvals for board users", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Waiting");
    const actor = { ...company.actor, source: "session" as const };
    const foreign = await seedCompanyWithBoardAccess(ctx.db, "Elsewhere");
    const [unassigned, review, foreignIssue] = await ctx.db.insert(issues).values([
      { companyId: company.companyId, title: "Nobody", status: "todo" },
      { companyId: company.companyId, title: "Review", status: "in_review" },
      { companyId: foreign.companyId, title: "Foreign", status: "todo" },
    ]).returning();
    const privateId = randomUUID();
    await ctx.db.insert(issues).values({ id: privateId, companyId: company.companyId, title: "Private", status: "todo", visibility: "private", privacyRootIssueId: privateId, responsibleUserId: "someone-else", createdByUserId: "someone-else" });
    const [approval] = await ctx.db.insert(approvals).values({ companyId: company.companyId, type: "request_board_approval", status: "pending", payload: { title: "Go?" } }).returning();
    await ctx.db.insert(issueApprovals).values({ companyId: company.companyId, issueId: review!.id, approvalId: approval!.id });

    const ids = [unassigned!.id, review!.id, privateId, foreignIssue!.id];
    const res = await request(app(actor)).get(url(company.companyId)).query({ ids: ids.join(",") }).expect(200);
    expect(res.headers["cache-control"]).toContain("no-store");
    const byId = new Map(res.body.map((r: { issueId: string }) => [r.issueId, r]));
    expect(byId.get(unassigned!.id)).toMatchObject({ kind: "unassigned" });
    expect(byId.get(review!.id)).toMatchObject({ kind: "approval", approvalTitle: "Go?" });
    expect(byId.size).toBe(2);
  });

  it("rejects malformed id lists", async () => {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Bad ids");
    await request(app({ ...company.actor, source: "session" as const })).get(url(company.companyId)).query({ ids: "nope" }).expect(400);
  });
});
