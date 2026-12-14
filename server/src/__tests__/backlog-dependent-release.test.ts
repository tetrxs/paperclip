import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { activityLog, agents, companies, createDb, issues } from "@paperclipai/db";
import { and, eq } from "drizzle-orm";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { issueService } from "../services/issues.js";
import { releaseReadyBacklogDependents } from "../services/backlog-dependent-release.js";

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

// A backlog task that waits on blockers and already has an agent is waiting,
// not parked: once its last blocker is done it moves to `todo`, so the
// blockers-resolved wake reaches it.
describeEmbeddedPostgres("backlog dependents when their blockers are done", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-backlog-release-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterAll(async () => { await tempDb?.cleanup(); });

  async function seed() {
    const companyId = randomUUID();
    const agentId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Backlog", issuePrefix: `B${randomUUID().slice(0, 5).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    await db.insert(agents).values({ id: agentId, companyId, name: "Sara", role: "engineer", adapterType: "claude_local", adapterConfig: {} });
    const svc = issueService(db);
    const create = (title: string, data: Record<string, unknown> = {}) =>
      svc.create(companyId, { title, status: "todo", priority: "medium", ...data } as never);
    return { companyId, agentId, svc, create };
  }

  const statusOf = async (id: string) =>
    (await db.select({ status: issues.status }).from(issues).where(eq(issues.id, id)))[0]?.status;

  it("moves an assigned backlog dependent to todo when its last blocker is done", async () => {
    const { agentId, svc, create } = await seed();
    const blockerA = await create("Grundlage");
    const blockerB = await create("Zweite Grundlage");
    const dependent = await create("Aufbau", { status: "backlog", assigneeAgentId: agentId });
    await svc.update(dependent.id, { blockedByIssueIds: [blockerA.id, blockerB.id] });

    await svc.update(blockerA.id, { status: "done" });
    expect(await releaseReadyBacklogDependents(db, blockerA.id)).toEqual([]);
    expect(await statusOf(dependent.id)).toBe("backlog");

    await svc.update(blockerB.id, { status: "done" });
    expect(await releaseReadyBacklogDependents(db, blockerB.id)).toEqual([dependent.id]);
    expect(await statusOf(dependent.id)).toBe("todo");
    expect(await svc.listWakeableBlockedDependents(blockerB.id)).toEqual([
      expect.objectContaining({ id: dependent.id, assigneeAgentId: agentId }),
    ]);
    const [entry] = await db.select().from(activityLog).where(and(eq(activityLog.entityId, dependent.id), eq(activityLog.action, "issue.updated")));
    expect(entry).toMatchObject({ actorType: "system", details: expect.objectContaining({ status: "todo", previousStatus: "backlog", reason: "blockers_done" }) });
  });

  it("leaves a backlog dependent without an agent parked", async () => {
    const { svc, create } = await seed();
    const blocker = await create("Grundlage");
    const dependent = await create("Aufbau", { status: "backlog" });
    await svc.update(dependent.id, { blockedByIssueIds: [blocker.id] });
    await svc.update(blocker.id, { status: "done" });
    expect(await releaseReadyBacklogDependents(db, blocker.id)).toEqual([]);
    expect(await statusOf(dependent.id)).toBe("backlog");
  });

  it("does not touch a dependent that already left the backlog", async () => {
    const { agentId, svc, create } = await seed();
    const blocker = await create("Grundlage");
    const dependent = await create("Aufbau", { status: "blocked", assigneeAgentId: agentId });
    await svc.update(dependent.id, { blockedByIssueIds: [blocker.id] });
    await svc.update(blocker.id, { status: "done" });
    expect(await releaseReadyBacklogDependents(db, blocker.id)).toEqual([]);
    expect(await statusOf(dependent.id)).toBe("blocked");
  });
});
