import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { companies, createDb } from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { issueService } from "../services/issues.js";
import { assertWaitReferencesLinked } from "../services/issue-wait-references.js";

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

// "Startet nach WEB-26" as text wakes nobody when WEB-26 is done; an agent
// that writes it must link the task.
describeEmbeddedPostgres("waits named only in a new task's text", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-wait-references-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterAll(async () => { await tempDb?.cleanup(); });

  async function seed() {
    const companyId = randomUUID();
    const issuePrefix = `W${[...randomUUID().replace(/-/g, "").slice(0, 6)].map((c) => String.fromCharCode(65 + parseInt(c, 16))).join("")}`;
    await db.insert(companies).values({ id: companyId, name: "Wait", issuePrefix, requireBoardApprovalForNewAgents: false });
    const svc = issueService(db);
    const open = await svc.create(companyId, { title: "Grundlage", status: "todo", priority: "medium" } as never);
    const closed = await svc.create(companyId, { title: "Alt", status: "done", priority: "medium" } as never);
    return { companyId, open, closed };
  }

  it("rejects an agent's task that waits for an open task it is not linked to", async () => {
    const { companyId, open } = await seed();
    await expect(assertWaitReferencesLinked(db, {
      actorType: "agent", companyId, status: "backlog",
      texts: ["Aufbau", `Startet nach ${open.identifier}.`], blockedByIssueIds: undefined,
    })).rejects.toMatchObject({ status: 422, details: { code: "issue_wait_reference_unlinked", references: [{ id: open.id, identifier: open.identifier }] } });
  });

  it("accepts the same task once it is linked", async () => {
    const { companyId, open } = await seed();
    await expect(assertWaitReferencesLinked(db, {
      actorType: "agent", companyId, status: "backlog",
      texts: [`Startet nach ${open.identifier}.`], blockedByIssueIds: [open.id],
    })).resolves.toBeUndefined();
  });

  it("lets a person write it, and ignores a wait for a task that is already done", async () => {
    const { companyId, open, closed } = await seed();
    await expect(assertWaitReferencesLinked(db, {
      actorType: "user", companyId, status: "todo", texts: [`nach ${open.identifier}`], blockedByIssueIds: undefined,
    })).resolves.toBeUndefined();
    await expect(assertWaitReferencesLinked(db, {
      actorType: "agent", companyId, status: "todo", texts: [`nach ${closed.identifier}`], blockedByIssueIds: undefined,
    })).resolves.toBeUndefined();
  });
});
