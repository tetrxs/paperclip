import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  agents,
  approvals,
  companies,
  createDb,
  heartbeatRuns,
  issueApprovals,
  issueRelations,
  issues,
  issueThreadInteractions,
} from "@paperclipai/db";
import { listWaitingReasons } from "../services/waiting-reason.ts";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

describeEmbeddedPostgres("listWaitingReasons", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-waiting-reasons-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterEach(async () => {
    await db.delete(issueThreadInteractions);
    await db.delete(heartbeatRuns);
    await db.delete(issueApprovals);
    await db.delete(approvals);
    await db.delete(issueRelations);
    await db.delete(issues);
    await db.delete(agents);
    await db.delete(companies);
  });

  afterAll(async () => {
    await tempDb?.cleanup();
  });

  it("finds each reason in one batch and skips closed, running and foreign tasks", async () => {
    const companyId = randomUUID();
    const otherCompanyId = randomUUID();
    for (const [id, prefix] of [[companyId, "TWA"], [otherCompanyId, "TWB"]] as const) {
      await db.insert(companies).values({ id, name: prefix, issuePrefix: `${prefix}${id.slice(0, 4).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    }
    const [mia] = await db.insert(agents).values({ companyId, name: "Mia", status: "idle" }).returning();
    const [paul] = await db.insert(agents).values({ companyId, name: "Paul", status: "paused", pauseReason: "budget", pausedAt: new Date() }).returning();
    let n = 0;
    const issue = async (title: string, values: Record<string, unknown> = {}, cid = companyId) => {
      n += 1;
      const [row] = await db.insert(issues).values({
        companyId: cid, title, status: "in_progress", priority: "medium", issueNumber: n, identifier: `TW-${n}`,
        assigneeAgentId: cid === companyId ? mia!.id : null, ...values,
      } as typeof issues.$inferInsert).returning();
      return row!;
    };
    const approvalTask = await issue("approval", { status: "in_review" });
    const questionTask = await issue("question");
    const blocking = await issue("blocking", { assigneeAgentId: null, status: "todo" });
    const blockedTask = await issue("blocked by", { status: "blocked" });
    const parent = await issue("parent");
    await issue("child", { parentId: parent.id, assigneeAgentId: null, status: "todo" });
    await issue("closed child", { parentId: parent.id, status: "done" });
    const budgetTask = await issue("budget", { assigneeAgentId: paul!.id, status: "todo" });
    const retryTask = await issue("retry");
    const runningTask = await issue("running");
    const failedTask = await issue("failed");
    const doneTask = await issue("done", { status: "done" });
    const foreign = await issue("foreign", { status: "todo" }, otherCompanyId);

    const [approval] = await db.insert(approvals).values({
      companyId, type: "request_board_approval", status: "pending", payload: { title: "Post?" },
    }).returning();
    await db.insert(issueApprovals).values({ companyId, issueId: approvalTask.id, approvalId: approval!.id });
    await db.insert(issueThreadInteractions).values({
      companyId, issueId: questionTask.id, kind: "request_confirmation", status: "pending", payload: { version: 1, prompt: "Ok?" },
    } as typeof issueThreadInteractions.$inferInsert);
    await db.insert(issueRelations).values({ companyId, issueId: blocking.id, relatedIssueId: blockedTask.id, type: "blocks" });
    const retryAt = new Date(Date.now() + 60_000);
    await db.insert(heartbeatRuns).values([
      { companyId, agentId: mia!.id, scopeKind: "issue", issueId: retryTask.id, status: "scheduled_retry", scheduledRetryAt: retryAt },
      { companyId, agentId: mia!.id, scopeKind: "issue", issueId: runningTask.id, status: "running" },
      { companyId, agentId: mia!.id, scopeKind: "issue", issueId: failedTask.id, status: "succeeded", createdAt: new Date(Date.now() - 120_000) },
      { companyId, agentId: mia!.id, scopeKind: "issue", issueId: failedTask.id, status: "failed", createdAt: new Date(Date.now() - 60_000), finishedAt: new Date() },
    ]);

    const ids = [approvalTask, questionTask, blocking, blockedTask, parent, budgetTask, retryTask, runningTask, failedTask, doneTask, foreign].map((row) => row.id);
    const byId = new Map((await listWaitingReasons(db, companyId, ids, { approvalReadCondition: sql<boolean>`true` })).map((r) => [r.issueId, r]));

    expect(byId.get(approvalTask.id)).toMatchObject({ kind: "approval", approvalId: approval!.id, approvalTitle: "Post?" });
    expect(byId.get(questionTask.id)).toMatchObject({ kind: "question" });
    expect(byId.get(blocking.id)).toMatchObject({ kind: "unassigned" });
    expect(byId.get(blockedTask.id)).toMatchObject({ kind: "blocker", relatedIssueId: blocking.id, relatedIssueIdentifier: blocking.identifier });
    expect(byId.get(parent.id)).toMatchObject({ kind: "subtask", openSubtasks: 1 });
    expect(byId.get(budgetTask.id)).toMatchObject({ kind: "budget", agentName: "Paul" });
    expect(byId.get(retryTask.id)).toMatchObject({ kind: "retry", until: retryAt.toISOString() });
    expect(byId.has(runningTask.id)).toBe(false);
    expect(byId.get(failedTask.id)).toMatchObject({ kind: "run_failed", agentName: "Mia" });
    expect(byId.has(doneTask.id)).toBe(false);
    expect(byId.has(foreign.id)).toBe(false);
  });

  it("leaves approvals out unless the caller may read them", async () => {
    const companyId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "TWC", issuePrefix: `TWC${companyId.slice(0, 4).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    const [row] = await db.insert(issues).values({
      companyId, title: "waits", status: "in_review", priority: "medium", issueNumber: 1, identifier: "TWC-1",
    }).returning();
    const [approval] = await db.insert(approvals).values({ companyId, type: "request_board_approval", status: "pending", payload: {} }).returning();
    await db.insert(issueApprovals).values({ companyId, issueId: row!.id, approvalId: approval!.id });
    const [reason] = await listWaitingReasons(db, companyId, [row!.id]);
    expect(reason).toMatchObject({ kind: "review" });
  });
});
