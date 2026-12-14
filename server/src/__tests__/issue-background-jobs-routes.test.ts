import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import request from "supertest";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  agentWakeupRequests,
  agents,
  companies,
  companyMemberships,
  createDb,
  executionWorkspaces,
  issueBackgroundJobs,
  issues,
} from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { errorHandler } from "../middleware/index.js";
import { issueBackgroundJobRoutes } from "../routes/issue-background-jobs.js";
import { heartbeatService } from "../services/heartbeat.js";
import { drainHeartbeatRunsToQuiescence } from "./helpers/drain-heartbeat-runs.js";

vi.mock("../adapters/index.ts", async () => {
  const actual = await vi.importActual<typeof import("../adapters/index.ts")>("../adapters/index.ts");
  return {
    ...actual,
    getServerAdapter: vi.fn(() => ({
      supportsLocalAgentJwt: false,
      execute: vi.fn(async () => ({ exitCode: 0, signal: null, timedOut: false, errorMessage: null, summary: "ok", provider: "test", model: "test" })),
    })),
  };
});

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

describeEmbeddedPostgres("issue background job routes", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let workdir = "";

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-issue-background-jobs-");
    db = createDb(tempDb.connectionString);
    workdir = await fs.mkdtemp(path.join(os.tmpdir(), "bg-job-route-"));
  }, 20_000);

  afterAll(async () => {
    await drainHeartbeatRunsToQuiescence(db, heartbeatService(db));
    await tempDb?.cleanup();
    await fs.rm(workdir, { recursive: true, force: true });
  });

  function appFor(actor: Record<string, unknown>) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => { (req as any).actor = actor; next(); });
    app.use("/api", issueBackgroundJobRoutes(db));
    app.use(errorHandler);
    return app;
  }

  async function seed(opts: { workspace?: "local" | "none" } = {}) {
    const companyId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Jobs", issuePrefix: `J${randomUUID().slice(0, 5).toUpperCase()}`, requireBoardApprovalForNewAgents: false, defaultResponsibleUserId: "user-1" });
    await db.insert(companyMemberships).values({ companyId, principalType: "user", principalId: "user-1", status: "active", membershipRole: "owner", updatedAt: new Date() });
    const [assignee, other] = [randomUUID(), randomUUID()];
    for (const [id, name] of [[assignee, "Runner"], [other, "Other"]] as const) {
      await db.insert(agents).values({ id, companyId, name, role: "engineer", status: "active", adapterType: "codex_local", adapterConfig: {}, runtimeConfig: {}, permissions: {} });
    }
    let executionWorkspaceId: string | null = null;
    if (opts.workspace !== "none") {
      executionWorkspaceId = randomUUID();
      await db.insert(executionWorkspaces).values({ id: executionWorkspaceId, companyId, mode: "shared_workspace", strategyType: "project_primary", name: "ws", cwd: workdir });
    }
    const issueId = randomUUID();
    await db.insert(issues).values({ id: issueId, companyId, title: "Release tests", status: "in_progress", priority: "medium", assigneeAgentId: assignee, executionWorkspaceId });
    const agentActor = (agentId: string) => ({ type: "agent", agentId, companyId, runId: null, source: "agent_jwt" });
    return { companyId, issueId, assignee, other, agentActor };
  }

  async function waitForJob(issueId: string) {
    for (let i = 0; i < 100; i++) {
      const [job] = await db.select().from(issueBackgroundJobs).where(eq(issueBackgroundJobs.issueId, issueId));
      if (job && !["queued", "running"].includes(job.status)) return job;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error("job did not end");
  }

  it("runs the assignee's command in the task workspace and wakes the assignee with its result", async () => {
    const s = await seed();
    const res = await request(appFor(s.agentActor(s.assignee)))
      .post(`/api/issues/${s.issueId}/background-jobs`)
      .send({ command: "echo 'Tests: 3 passed'; exit 0" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: "running", cwd: workdir });

    const job = await waitForJob(s.issueId);
    expect(job).toMatchObject({ status: "succeeded", exitCode: 0, outputTail: "Tests: 3 passed" });
    let wake: typeof agentWakeupRequests.$inferSelect | undefined;
    for (let i = 0; i < 100 && !wake; i++) {
      [wake] = await db.select().from(agentWakeupRequests).where(eq(agentWakeupRequests.reason, "background_job_finished"));
      if (!wake) await new Promise((r) => setTimeout(r, 50));
    }
    expect(wake).toMatchObject({ agentId: s.assignee });

    const list = await request(appFor(s.agentActor(s.other))).get(`/api/issues/${s.issueId}/background-jobs`);
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
  });

  it("lets only the task's assignee agent start a job", async () => {
    const s = await seed();
    const byOther = await request(appFor(s.agentActor(s.other))).post(`/api/issues/${s.issueId}/background-jobs`).send({ command: "true" });
    expect(byOther.status).toBe(403);
    const byBoard = await request(appFor({ type: "board", userId: "u1", companyIds: [s.companyId], source: "local_implicit", isInstanceAdmin: true }))
      .post(`/api/issues/${s.issueId}/background-jobs`).send({ command: "true" });
    expect(byBoard.status).toBe(403);
  });

  it("refuses a task without a local workspace", async () => {
    const s = await seed({ workspace: "none" });
    const res = await request(appFor(s.agentActor(s.assignee))).post(`/api/issues/${s.issueId}/background-jobs`).send({ command: "true" });
    expect(res.status).toBe(422);
  });
});
