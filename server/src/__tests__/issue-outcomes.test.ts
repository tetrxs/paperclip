import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import {
  approvals,
  assets,
  companies,
  issueApprovals,
  createDb,
  documents,
  issueAttachments,
  issueDocuments,
  issueWorkProducts,
  issues,
} from "@paperclipai/db";
import { listIssueOutcomes } from "../services/issue-outcomes.ts";
import {
  getEmbeddedPostgresTestSupport,
  startEmbeddedPostgresTestDatabase,
} from "./helpers/embedded-postgres.js";

const embeddedPostgresSupport = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = embeddedPostgresSupport.supported ? describe : describe.skip;

describeEmbeddedPostgres("listIssueOutcomes", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-issue-outcomes-");
    db = createDb(tempDb.connectionString);
  }, 20_000);

  afterEach(async () => {
    await db.delete(issueApprovals);
    await db.delete(approvals);
    await db.delete(issueWorkProducts);
    await db.delete(issueAttachments);
    await db.delete(assets);
    await db.delete(issueDocuments);
    await db.delete(documents);
    await db.delete(issues);
    await db.delete(companies);
  });

  afterAll(async () => {
    await tempDb?.cleanup();
  });

  async function seed() {
    const companyId = randomUUID();
    const otherCompanyId = randomUUID();
    const ids = { social: randomUUID(), code: randomUUID(), empty: randomUUID(), foreign: randomUUID() };
    for (const [id, prefix] of [[companyId, "TOA"], [otherCompanyId, "TOB"]] as const) {
      await db.insert(companies).values({ id, name: prefix, issuePrefix: `${prefix}${id.slice(0, 4).toUpperCase()}`, requireBoardApprovalForNewAgents: false });
    }
    const issue = (id: string, n: number, cid = companyId) => ({
      id, companyId: cid, title: `Issue ${n}`, status: "done" as const, priority: "medium" as const, issueNumber: n, identifier: `TOA-${n}-${id.slice(0, 4)}`,
    });
    await db.insert(issues).values([issue(ids.social, 1), issue(ids.code, 2), issue(ids.empty, 3), issue(ids.foreign, 1, otherCompanyId)]);

    const doc = async (issueId: string, key: string, cid = companyId) => {
      const [row] = await db.insert(documents).values({ companyId: cid, title: key, latestBody: "body" }).returning();
      await db.insert(issueDocuments).values({ companyId: cid, issueId, documentId: row!.id, key });
    };
    await doc(ids.social, "draft-monday");
    await doc(ids.social, "draft-friday");
    await doc(ids.social, "continuation-summary");
    await doc(ids.code, "continuation-summary");
    await doc(ids.foreign, "draft", otherCompanyId);

    const attach = async (issueId: string, contentType: string) => {
      const [asset] = await db.insert(assets).values({
        companyId, provider: "local", objectKey: randomUUID(), contentType, byteSize: 3, sha256: "x",
      }).returning();
      await db.insert(issueAttachments).values({ companyId, issueId, assetId: asset!.id });
      return asset!.id;
    };
    const imageA = await attach(ids.social, "image/png");
    await attach(ids.social, "image/jpeg");
    await attach(ids.social, "application/pdf");

    const product = (issueId: string, extra: Partial<typeof issueWorkProducts.$inferInsert>) => ({
      companyId, issueId, type: "artifact", provider: "paperclip", title: "p", status: "active", ...extra,
    });
    await db.insert(issueWorkProducts).values([
      // Paperclip registers every uploaded attachment as an artifact; it must not count twice.
      product(ids.social, { externalId: imageA, metadata: { attachmentId: imageA } }),
      product(ids.social, { type: "preview_url", provider: "custom", url: "https://example.com" }),
      product(ids.social, { type: "preview_url", provider: "custom", status: "archived" }),
      product(ids.code, { type: "pull_request", provider: "github", metadata: { additions: 120, deletions: 30, changedFiles: 4 } }),
      product(ids.code, { type: "commit", provider: "github", metadata: { additions: 5, deletions: 1, changedFiles: 1 } }),
    ]);
    return { companyId, ids };
  }

  it("summarizes documents, attachments by kind, work products by type and changed files", async () => {
    const { companyId, ids } = await seed();
    const rows = await listIssueOutcomes(db, companyId, [ids.social, ids.code, ids.empty, ids.foreign]);
    const byId = new Map(rows.map((row) => [row.issueId, row]));

    expect(byId.get(ids.social)).toEqual({
      issueId: ids.social,
      documents: 2,
      attachments: { images: 2, videos: 0, pdfs: 1, other: 0 },
      workProducts: { preview_url: 1 },
      changes: null,
      pendingApprovalIds: [],
    });
    expect(byId.get(ids.code)).toEqual({
      issueId: ids.code,
      documents: 0,
      attachments: { images: 0, videos: 0, pdfs: 0, other: 0 },
      workProducts: { pull_request: 1, commit: 1 },
      changes: { changedFiles: 4, additions: 120, deletions: 30 },
      pendingApprovalIds: [],
    });
    expect(byId.has(ids.empty)).toBe(false);
    expect(byId.has(ids.foreign)).toBe(false);
  });

  it("lists pending approvals per issue when the caller passes an approval read condition", async () => {
    const { companyId, ids } = await seed();
    const approval = async (status: string, issueIds: string[], createdAt: Date) => {
      const [row] = await db.insert(approvals).values({
        companyId, type: "request_board_approval", status, payload: {}, createdAt,
      }).returning();
      for (const issueId of issueIds) await db.insert(issueApprovals).values({ companyId, issueId, approvalId: row!.id });
      return row!.id;
    };
    const older = await approval("pending", [ids.empty, ids.code], new Date("2026-12-01T10:00:00Z"));
    const revision = await approval("revision_requested", [ids.empty], new Date("2026-12-02T10:00:00Z"));
    await approval("approved", [ids.empty], new Date("2026-12-03T10:00:00Z"));
    await approval("rejected", [ids.social], new Date("2026-12-03T10:00:00Z"));

    const withApprovals = await listIssueOutcomes(db, companyId, [ids.social, ids.code, ids.empty], {
      approvalReadCondition: sql<boolean>`true`,
    });
    const byId = new Map(withApprovals.map((row) => [row.issueId, row]));
    // An issue whose only "output" is a pending approval still gets a row.
    expect(byId.get(ids.empty)).toEqual({
      issueId: ids.empty,
      documents: 0,
      attachments: { images: 0, videos: 0, pdfs: 0, other: 0 },
      workProducts: {},
      changes: null,
      pendingApprovalIds: [older, revision],
    });
    expect(byId.get(ids.code)?.pendingApprovalIds).toEqual([older]);
    expect(byId.get(ids.social)?.pendingApprovalIds).toEqual([]);

    // Without a read condition approvals stay out, and the condition is applied.
    const without = await listIssueOutcomes(db, companyId, [ids.empty, ids.code]);
    expect(without.map((row) => row.issueId)).toEqual([ids.code]);
    const denied = await listIssueOutcomes(db, companyId, [ids.empty], { approvalReadCondition: sql<boolean>`false` });
    expect(denied).toEqual([]);
  });

  it("returns nothing for an empty id list", async () => {
    const { companyId } = await seed();
    expect(await listIssueOutcomes(db, companyId, [])).toEqual([]);
  });
});
