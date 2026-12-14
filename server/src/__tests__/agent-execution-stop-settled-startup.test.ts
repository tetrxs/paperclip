import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agents, companies, createDb, heartbeatRuns } from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { agentExecutionStopBlocker } from "../services/agent-execution-stop.js";

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

// A pause that cancels a conversation-adapter run while it is still starting
// must not hold the agent in `pausing` forever: the executor's settlement
// receipt proves that no provider process was ever started.
describeEmbeddedPostgres("agent execution stop after a cancelled startup", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-agent-execution-stop-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterAll(async () => { await tempDb?.cleanup(); });

  async function seed(resultJson: Record<string, unknown>, errorCode = "cancelled", extra: Partial<typeof heartbeatRuns.$inferInsert> = {}) {
    const companyId = randomUUID();
    const agentId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Stop", issuePrefix: `S${randomUUID().slice(0, 5).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    await db.insert(agents).values({ id: agentId, companyId, name: "Paul", role: "engineer", adapterType: "claude_local", adapterConfig: {} });
    const finishedAt = new Date();
    await db.insert(heartbeatRuns).values({
      id: randomUUID(), companyId, agentId, status: "cancelled", runtimeMode: "legacy", executionStage: "settled",
      invocationSource: "assignment", startedAt: new Date(finishedAt.getTime() - 200), finishedAt, errorCode,
      runnerProfileJson: { adapterDispatch: { adapterType: "claude_local" } }, resultJson, ...extra,
    });
    return agentId;
  }

  const cancelledAtStartup = {
    stopReason: "cancelled",
    cancellation: { reason: "Agent lifecycle stop requested", source: "control_plane", expected: true, initiator: { type: "system" }, recordedAt: new Date().toISOString() },
    startupCancellation: { errorCode: "cancelled", requestedAt: new Date().toISOString(), beforeNativeSelection: false },
  };

  it("accepts the settled preparation receipt as proof that the run stopped", async () => {
    const agentId = await seed({ ...cancelledAtStartup,
      executionRecovery: { kind: "bootstrap", providerWorkStarted: false, preparationSettledAt: new Date().toISOString() } });
    expect(await agentExecutionStopBlocker(db, [agentId])).toBeNull();
  });

  it("still waits while the preparation has not settled", async () => {
    const agentId = await seed(cancelledAtStartup);
    expect(await agentExecutionStopBlocker(db, [agentId])).toBe("legacy_stop_unproven");
  });

  it("still waits when provider work started", async () => {
    const agentId = await seed({ ...cancelledAtStartup,
      executionRecovery: { kind: "bootstrap", providerWorkStarted: true, preparationSettledAt: new Date().toISOString() } });
    expect(await agentExecutionStopBlocker(db, [agentId])).toBe("legacy_stop_unproven");
  });

  // A wake that reaches an agent while it is being paused is cancelled at
  // execution start, before any adapter runs; that run must not hold the
  // pause either.
  const refusedAtExecutionStart = {
    stopReason: "cancelled",
    cancellation: { reason: "Execution stopped without a recorded cancellation request: Cancelled: agent not invokable at execution-start", source: "unknown", expected: false, initiator: { type: "system" }, recordedAt: new Date().toISOString() },
  };

  it("accepts a run refused at execution start because the agent was not invokable", async () => {
    const agentId = await seed(refusedAtExecutionStart, "agent_not_invokable");
    expect(await agentExecutionStopBlocker(db, [agentId])).toBeNull();
  });

  it("still waits for a refused run that shows a provider session", async () => {
    const agentId = await seed(refusedAtExecutionStart, "agent_not_invokable", { sessionIdAfter: "session-1" });
    expect(await agentExecutionStopBlocker(db, [agentId])).toBe("legacy_stop_unproven");
  });
});
