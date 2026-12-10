import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  agents,
  agentWakeupRequests,
  authUsers,
  companies,
  companyMemberships,
  createDb,
  environmentLeases,
  heartbeatRuns,
  issues,
} from "@paperclipai/db";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";

const mockAdapterExecute = vi.hoisted(() =>
  vi.fn(async () => ({
    exitCode: 0,
    signal: null,
    timedOut: false,
    errorMessage: null,
    summary: "Reviewed.",
    provider: "test",
    model: "test-model",
  })),
);

vi.mock("../telemetry.ts", () => ({
  getTelemetryClient: () => ({ track: vi.fn(), hashPrivateRef: (value: string) => value }),
}));

vi.mock("../adapters/index.ts", async () => {
  const actual = await vi.importActual<typeof import("../adapters/index.ts")>("../adapters/index.ts");
  return {
    ...actual,
    getServerAdapter: vi.fn(() => ({
      supportsLocalAgentJwt: false,
      execute: mockAdapterExecute,
    })),
  };
});

import { heartbeatService } from "../services/heartbeat.ts";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

if (!embeddedPostgresSupport.supported) {
  console.warn(
    `Skipping handoff owner rewake tests on this host: ${embeddedPostgresSupport.reason ?? "unsupported environment"}`,
  );
}

// An agent that hands its own task to the next execution-stage participant has
// its legacy run cancelled by the reassignment. The run's environment lease is
// released moments later by the executor's cleanup. The next owner's wake is
// admitted in between, sees the not-yet-released lease (execution_owner_active)
// and is recorded as a skipped execution wait. Nothing re-admitted it, so the
// review stage stalled until a person pressed Retry.
describeEmbeddedPostgres("next owner wake after a legacy self-handoff", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let sequence = 0;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-handoff-rewake-");
    db = createDb(tempDb.connectionString);
  }, 60_000);

  afterEach(async () => {
    await heartbeatService(db).drainActiveRunExecutions();
    mockAdapterExecute.mockClear();
  });

  afterAll(async () => {
    await db?.$client.end();
    await tempDb?.cleanup();
  });

  async function seedHandoff() {
    const companyId = randomUUID();
    const reviewerA = randomUUID();
    const reviewerB = randomUUID();
    const issueId = randomUUID();
    const handedOffRunId = randomUUID();
    const issuePrefix = `HOR${++sequence}`;
    await db.insert(companies).values({
      id: companyId, name: "Handoff Co", issuePrefix, requireBoardApprovalForNewAgents: false,
    });
    // Dispatch requires a responsible person with an active membership.
    const ownerUserId = randomUUID();
    await db.insert(authUsers).values({ id: ownerUserId, name: "Owner", email: `${ownerUserId}@example.test`,
      createdAt: new Date(), updatedAt: new Date() });
    await db.insert(companyMemberships).values({
      companyId, principalType: "user", principalId: ownerUserId, membershipRole: "owner", status: "active",
    });
    await db.insert(agents).values([reviewerA, reviewerB].map((id, index) => ({
      id, companyId, name: index === 0 ? "Paula" : "Sven", role: "engineer", status: "idle",
      adapterType: "claude_local", adapterConfig: {},
      runtimeConfig: { heartbeat: { wakeOnDemand: true, maxConcurrentRuns: 2 } }, permissions: {},
    })));
    // State right after reviewer A approved her stage: the task belongs to B.
    await db.insert(issues).values({
      id: issueId, companyId, identifier: `${issuePrefix}-1`, title: "Review the plugin skeleton",
      status: "in_review", priority: "medium", assigneeAgentId: reviewerB,
    });
    // A's own run was cancelled by the reassignment; its lease is still held.
    await db.insert(heartbeatRuns).values({
      id: handedOffRunId, companyId, agentId: reviewerA, invocationSource: "assignment", triggerDetail: "system",
      status: "cancelled", runtimeMode: "legacy", errorCode: "issue_reassigned", error: "Cancelled before issue reassignment",
      startedAt: new Date(Date.now() - 60_000), finishedAt: new Date(),
      contextSnapshot: { issueId, wakeReason: "execution_review_requested" },
      runnerProfileJson: { adapterDispatch: { adapterType: "claude_local" } },
    });
    const [lease] = await db.insert(environmentLeases).values({
      companyId, heartbeatRunId: handedOffRunId, issueId, provider: "local", status: "active",
    }).returning();
    return { companyId, reviewerA, reviewerB, issueId, handedOffRunId, leaseId: lease!.id };
  }

  function stageContext(f: Awaited<ReturnType<typeof seedHandoff>>) {
    return {
      source: "issue.execution_stage", issueId: f.issueId, taskId: f.issueId, taskKey: f.issueId,
      wakeReason: "execution_review_requested", wakeSource: "assignment", wakeTriggerDetail: "system",
      interruptedRunId: f.handedOffRunId,
      executionStage: { wakeRole: "reviewer", stageType: "review", allowedActions: ["approve", "request_changes"] },
    };
  }

  async function requestNextOwnerWake(f: Awaited<ReturnType<typeof seedHandoff>>) {
    return heartbeatService(db).wakeup(f.reviewerB, {
      source: "assignment", triggerDetail: "system", reason: "execution_review_requested",
      requestedByActorType: "agent", requestedByActorId: f.reviewerA,
      payload: { issueId: f.issueId, mutation: "update", interruptedRunId: f.handedOffRunId },
      contextSnapshot: stageContext(f),
    });
  }

  async function releaseLease(leaseId: string) {
    await db.update(environmentLeases).set({ status: "expired", releasedAt: new Date(), updatedAt: new Date() })
      .where(eq(environmentLeases.id, leaseId));
  }

  async function wakesFor(companyId: string, agentId: string) {
    return db.select().from(agentWakeupRequests).where(and(
      eq(agentWakeupRequests.companyId, companyId), eq(agentWakeupRequests.agentId, agentId),
    )).orderBy(agentWakeupRequests.requestedAt);
  }

  async function runsFor(companyId: string, agentId: string, issueId: string) {
    return db.select().from(heartbeatRuns).where(and(
      eq(heartbeatRuns.companyId, companyId), eq(heartbeatRuns.agentId, agentId),
      sql`${heartbeatRuns.contextSnapshot}->>'issueId' = ${issueId}`,
    ));
  }

  it("records the next owner's wake as a skipped execution wait while the handed-off lease is held", async () => {
    const f = await seedHandoff();
    await requestNextOwnerWake(f);
    const [wake] = await wakesFor(f.companyId, f.reviewerB);
    expect(wake).toMatchObject({
      status: "skipped", reason: "execution_reconciliation_required", runId: null,
      payload: expect.objectContaining({ issueId: f.issueId, interruptedRunId: f.handedOffRunId }),
    });
    expect(await runsFor(f.companyId, f.reviewerB, f.issueId)).toHaveLength(0);
  });

  it("wakes the next owner once the handed-off run's cleanup released its lease", async () => {
    const f = await seedHandoff();
    await requestNextOwnerWake(f);
    await releaseLease(f.leaseId);

    const heartbeat = heartbeatService(db);
    expect(await heartbeat.rewakeNextOwnerAfterHandoffCleanup(f.handedOffRunId)).toBe(true);
    // Exactly once: a repeated cleanup signal does not start a second turn.
    expect(await heartbeat.rewakeNextOwnerAfterHandoffCleanup(f.handedOffRunId)).toBe(false);

    const runs = await runsFor(f.companyId, f.reviewerB, f.issueId);
    expect(runs).toHaveLength(1);
    expect(runs[0]!.contextSnapshot).toMatchObject({
      issueId: f.issueId, wakeReason: "execution_review_requested",
      executionStage: expect.objectContaining({ stageType: "review" }),
    });
    const wakes = await wakesFor(f.companyId, f.reviewerB);
    expect(wakes.filter(w => w.runId === runs[0]!.id)).toHaveLength(1);
    expect(wakes.find(w => w.runId === runs[0]!.id)).toMatchObject({
      source: "assignment", reason: "execution_review_requested", requestedByActorId: f.reviewerA,
    });
  });

  it("does nothing while the handed-off lease is still held", async () => {
    const f = await seedHandoff();
    await requestNextOwnerWake(f);
    expect(await heartbeatService(db).rewakeNextOwnerAfterHandoffCleanup(f.handedOffRunId)).toBe(false);
    expect(await runsFor(f.companyId, f.reviewerB, f.issueId)).toHaveLength(0);
  });

  it.each([
    ["the task moved on to someone else", async (f: Awaited<ReturnType<typeof seedHandoff>>) => {
      await db.update(issues).set({ assigneeAgentId: f.reviewerA }).where(eq(issues.id, f.issueId));
    }],
    ["the task was closed", async (f: Awaited<ReturnType<typeof seedHandoff>>) => {
      await db.update(issues).set({ status: "done" }).where(eq(issues.id, f.issueId));
    }],
    ["the run was not stopped by a reassignment", async (f: Awaited<ReturnType<typeof seedHandoff>>) => {
      await db.update(heartbeatRuns).set({ errorCode: "cancelled_by_user" }).where(eq(heartbeatRuns.id, f.handedOffRunId));
    }],
  ])("does not rewake when %s", async (_label, mutate) => {
    const f = await seedHandoff();
    await requestNextOwnerWake(f);
    await releaseLease(f.leaseId);
    await mutate(f);
    expect(await heartbeatService(db).rewakeNextOwnerAfterHandoffCleanup(f.handedOffRunId)).toBe(false);
    expect(await runsFor(f.companyId, f.reviewerB, f.issueId)).toHaveLength(0);
  });

  it("ignores skipped waits that belong to another handoff", async () => {
    const f = await seedHandoff();
    await heartbeatService(db).wakeup(f.reviewerB, {
      source: "assignment", triggerDetail: "system", reason: "execution_review_requested",
      requestedByActorType: "agent", requestedByActorId: f.reviewerA,
      payload: { issueId: f.issueId, mutation: "update", interruptedRunId: randomUUID() },
      contextSnapshot: { ...stageContext(f), interruptedRunId: randomUUID() },
    });
    await releaseLease(f.leaseId);
    expect(await heartbeatService(db).rewakeNextOwnerAfterHandoffCleanup(f.handedOffRunId)).toBe(false);
    expect(await runsFor(f.companyId, f.reviewerB, f.issueId)).toHaveLength(0);
  });
});
