import express from "express";
import request from "supertest";
import { and, eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { activityLog, agents, heartbeatRuns, issueWorkProducts, issues } from "@paperclipai/db";
import { issueRoutes } from "../routes/issues.js";
import { errorHandler } from "../middleware/index.js";
import { describeEmbeddedPostgres, seedCompanyWithBoardAccess, useEmbeddedPostgres, type BoardActor } from "./helpers/route-test-harness.js";

describeEmbeddedPostgres("work product action route", () => {
  const ctx = useEmbeddedPostgres("paperclip-work-product-actions-");

  async function fixture(metadata: Record<string, unknown> = { state: "open", draft: false }, opts: { viaRun?: boolean; agentStatus?: string } = {}) {
    const company = await seedCompanyWithBoardAccess(ctx.db, "Actions");
    const [emil, lena] = await ctx.db.insert(agents).values([
      { companyId: company.companyId, name: "Emil", role: "engineer", adapterType: "process", status: opts.agentStatus ?? "idle" },
      { companyId: company.companyId, name: "Lena", role: "ceo", adapterType: "process" },
    ]).returning();
    const [issue] = await ctx.db.insert(issues).values({
      companyId: company.companyId, title: "Fix login", status: "done", assigneeAgentId: lena!.id,
    }).returning();
    const [run] = opts.viaRun === false ? [null] : await ctx.db.insert(heartbeatRuns).values({
      companyId: company.companyId, agentId: emil!.id, status: "succeeded",
    }).returning();
    const [product] = await ctx.db.insert(issueWorkProducts).values({
      companyId: company.companyId, issueId: issue!.id, type: "pull_request", provider: "github", status: "active",
      title: "Fix login redirect", url: "https://github.com/example/app/pull/7", metadata,
      createdByRunId: run?.id ?? null,
    }).returning();
    return { ...company, actor: { ...company.actor, source: "session" as const }, emil: emil!, lena: lena!, issue: issue!, product: product! };
  }

  function app(
    actor: BoardActor | Express.Request["actor"],
    wake = vi.fn(async (..._args: unknown[]): Promise<{ id: string } | null> => ({ id: "run-1" })),
  ) {
    const result = express();
    result.use(express.json());
    result.use((req, _res, next) => { req.actor = actor as Express.Request["actor"]; next(); });
    result.use("/api", issueRoutes(ctx.db, {} as never, { workProductActionEnqueueWakeup: wake as never }));
    result.use(errorHandler);
    return { app: result, wake };
  }

  const stored = async (id: string) => (await ctx.db.select().from(issueWorkProducts).where(eq(issueWorkProducts.id, id)))[0]!;

  it("records the request and wakes the agent whose run produced the result", async () => {
    const f = await fixture();
    const { app: server, wake } = app(f.actor);
    const res = await request(server).post(`/api/work-products/${f.product.id}/actions/merge`).send({ note: "squash please" }).expect(200);
    expect(res.body.runId).toBe("run-1");
    expect(res.body.workProduct.metadata.pendingAction).toMatchObject({ key: "merge", label: "Merge", agentId: f.emil.id, note: "squash please" });

    expect(wake).toHaveBeenCalledTimes(1);
    const [agentId, options] = wake.mock.calls[0] as unknown as [string, { reason: string; payload: { prompt: string }; contextSnapshot: Record<string, unknown> }];
    expect(agentId).toBe(f.emil.id);
    expect(options.reason).toBe("work_product_action");
    expect(options.payload.prompt).toContain(`[work-product-action] issue=${f.issue.id} workProduct=${f.product.id} action=merge`);
    // Like mention wakes, the run is not bound to the task: the task is usually done,
    // and Paperclip cancels task-bound runs on done tasks or tasks owned by someone else.
    expect(options.contextSnapshot).toMatchObject({ wakeReason: "work_product_action" });
    expect(options.contextSnapshot).not.toHaveProperty("issueId");
    expect(options.contextSnapshot).not.toHaveProperty("taskId");
    expect(options.payload).not.toHaveProperty("issueId");

    const metadata = (await stored(f.product.id)).metadata as Record<string, unknown>;
    expect(metadata.state).toBe("open");
    expect(metadata.pendingAction).toMatchObject({ key: "merge" });
    const logged = await ctx.db.select().from(activityLog)
      .where(and(eq(activityLog.entityId, f.issue.id), eq(activityLog.action, "issue.work_product_action_requested")));
    expect(logged).toHaveLength(1);
    expect(logged[0]!.details).toMatchObject({ workProductId: f.product.id, action: "merge", agentId: f.emil.id });
  });

  it("refuses a second request while the first one is pending", async () => {
    const f = await fixture();
    const { app: server, wake } = app(f.actor);
    await request(server).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(200);
    const res = await request(server).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(409);
    expect(res.body.error).toMatch(/already requested/i);
    expect(wake).toHaveBeenCalledTimes(1);
  });

  it("refuses actions the result does not offer", async () => {
    const f = await fixture({ state: "draft", draft: true });
    const { app: server, wake } = app(f.actor);
    const res = await request(server).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(409);
    expect(res.body.error).toMatch(/not available/i);
    await request(server).post(`/api/work-products/${f.product.id}/actions/delete_everything`).send({}).expect(409);
    expect(wake).not.toHaveBeenCalled();
  });

  it("runs actions an agent declared, falling back to the assignee without a producing run", async () => {
    const f = await fixture({ kind: "scheduled_post", actions: [{ key: "publish_now", label: "Publish now" }] }, { viaRun: false });
    const { app: server, wake } = app(f.actor);
    await request(server).post(`/api/work-products/${f.product.id}/actions/publish_now`).send({}).expect(200);
    expect(wake.mock.calls[0]![0]).toBe(f.lena.id);
  });

  it("only lets board users act, and checks the note", async () => {
    const f = await fixture();
    const agentActor: Express.Request["actor"] = { type: "agent", agentId: f.emil.id, companyId: f.companyId, source: "agent_key" };
    await request(app(agentActor).app).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(403);
    await request(app(f.actor).app).post(`/api/work-products/${f.product.id}/actions/merge`).send({ note: "x".repeat(501) }).expect(400);
    const foreign = await fixture();
    // Another company does not learn that the result exists.
    await request(app(foreign.actor).app).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(404);
  });

  it("says who cannot act and leaves nothing half done when the wake fails", async () => {
    const paused = await fixture(undefined, { agentStatus: "paused" });
    const res = await request(app(paused.actor).app).post(`/api/work-products/${paused.product.id}/actions/merge`).send({}).expect(409);
    expect(res.body.error).toBe("Emil is paused, so nobody can carry this out right now.");

    const f = await fixture();
    const { app: server } = app(f.actor, vi.fn(async () => null));
    const failed = await request(server).post(`/api/work-products/${f.product.id}/actions/merge`).send({}).expect(409);
    expect(failed.body.error).toMatch(/could not wake Emil/i);
    expect(((await stored(f.product.id)).metadata as Record<string, unknown>).pendingAction).toBeUndefined();
  });
});
