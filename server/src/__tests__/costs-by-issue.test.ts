import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { agents, companies, costEvents, createDb, issues } from "@paperclipai/db";
import { costService } from "../services/costs.ts";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

describeEmbeddedPostgres("costService.byIssues", () => {
  let db!: ReturnType<typeof createDb>;
  let costs!: ReturnType<typeof costService>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-costs-by-issue-");
    db = createDb(tempDb.connectionString);
    costs = costService(db);
  }, 20_000);

  afterEach(async () => {
    await db.delete(costEvents);
    await db.delete(issues);
    await db.delete(agents);
    await db.delete(companies);
  });

  afterAll(async () => {
    await tempDb?.cleanup();
  });

  async function seed() {
    const companyId = randomUUID();
    const otherCompanyId = randomUUID();
    const agentId = randomUUID();
    const otherAgentId = randomUUID();
    const ids = { root: randomUUID(), child: randomUUID(), harness: randomUUID(), plain: randomUUID(), free: randomUUID(), foreign: randomUUID() };
    for (const [id, prefix] of [[companyId, "TCA"], [otherCompanyId, "TCB"]] as const) {
      await db.insert(companies).values({ id, name: prefix, issuePrefix: `${prefix}${id.slice(0, 4).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    }
    for (const [id, cid] of [[agentId, companyId], [otherAgentId, otherCompanyId]] as const) {
      await db.insert(agents).values({ id, companyId: cid, name: "Agent", role: "engineer", status: "active", adapterType: "claude_local", adapterConfig: {}, runtimeConfig: {}, permissions: {} });
    }
    const issue = (id: string, n: number, extra: Partial<typeof issues.$inferInsert> = {}) => ({
      id, companyId, title: `Issue ${n}`, status: "done" as const, priority: "medium" as const, issueNumber: n, identifier: `TCA-${n}`, ...extra,
    });
    await db.insert(issues).values([
      issue(ids.root, 1),
      issue(ids.child, 2, { parentId: ids.root }),
      issue(ids.harness, 3, { parentId: ids.root, workMode: "skill_test", harnessKind: "skill_test" }),
      issue(ids.plain, 4),
      issue(ids.free, 5),
      { ...issue(ids.foreign, 1), companyId: otherCompanyId, identifier: "TCB-1" },
    ]);
    const cost = (issueId: string, costCents: number, cid = companyId, aid = agentId) => ({
      companyId: cid, agentId: aid, issueId, provider: "anthropic", biller: "anthropic", billingType: "metered_api" as const,
      model: "claude", inputTokens: 1, cachedInputTokens: 0, outputTokens: 1, costCents, occurredAt: new Date(),
    });
    await db.insert(costEvents).values([
      cost(ids.root, 10),
      cost(ids.child, 25),
      cost(ids.child, 5),
      cost(ids.harness, 1000),
      cost(ids.plain, 7),
      cost(ids.foreign, 500, otherCompanyId, otherAgentId),
    ]);
    return { companyId, ids };
  }

  it("sums each issue with its visible descendants and omits issues without cost", async () => {
    const { companyId, ids } = await seed();
    const rows = await costs.byIssues(companyId, [ids.root, ids.child, ids.plain, ids.free, ids.foreign]);
    const byId = Object.fromEntries(rows.map((row) => [row.issueId, row.costCents]));
    expect(byId).toEqual({ [ids.root]: 40, [ids.child]: 30, [ids.plain]: 7 });
  });

  it("returns nothing for an empty request", async () => {
    const { companyId } = await seed();
    expect(await costs.byIssues(companyId, [])).toEqual([]);
  });
});
