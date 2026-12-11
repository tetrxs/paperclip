import { and, eq, inArray, ne, sql } from "drizzle-orm";
import {
  assets,
  issueAttachments,
  issueDocuments,
  issueWorkProducts,
  type Db,
} from "@paperclipai/db";
import {
  SYSTEM_ISSUE_DOCUMENT_KEYS,
  type IssueOutcomeSummary,
  type IssueWorkProductType,
} from "@paperclipai/shared";

function count(value: unknown): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

function metadataCount(metadata: Record<string, unknown> | null, key: string): number {
  const value = metadata?.[key];
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

/**
 * Summarizes what each issue has produced: documents, attachments by kind,
 * work products by type and changed files. Callers must pass ids the actor may
 * read; issues outside `companyId` are ignored and issues with no output are
 * omitted.
 */
export async function listIssueOutcomes(
  db: Db,
  companyId: string,
  issueIds: readonly string[],
): Promise<IssueOutcomeSummary[]> {
  const ids = [...new Set(issueIds)];
  if (ids.length === 0) return [];

  const [docRows, attachmentRows, productRows] = await Promise.all([
    db
      .select({ issueId: issueDocuments.issueId, n: sql<number>`count(*)` })
      .from(issueDocuments)
      .where(and(
        eq(issueDocuments.companyId, companyId),
        inArray(issueDocuments.issueId, ids),
        sql`${issueDocuments.key} not in (${sql.join(SYSTEM_ISSUE_DOCUMENT_KEYS.map((key) => sql`${key}`), sql`, `)})`,
      ))
      .groupBy(issueDocuments.issueId),
    db
      .select({
        issueId: issueAttachments.issueId,
        images: sql<number>`count(*) filter (where ${assets.contentType} like 'image/%')`,
        videos: sql<number>`count(*) filter (where ${assets.contentType} like 'video/%')`,
        total: sql<number>`count(*)`,
      })
      .from(issueAttachments)
      .innerJoin(assets, eq(assets.id, issueAttachments.assetId))
      .where(and(eq(issueAttachments.companyId, companyId), inArray(issueAttachments.issueId, ids)))
      .groupBy(issueAttachments.issueId),
    db
      .select({
        issueId: issueWorkProducts.issueId,
        type: issueWorkProducts.type,
        provider: issueWorkProducts.provider,
        metadata: issueWorkProducts.metadata,
      })
      .from(issueWorkProducts)
      .where(and(
        eq(issueWorkProducts.companyId, companyId),
        inArray(issueWorkProducts.issueId, ids),
        ne(issueWorkProducts.status, "archived"),
      )),
  ]);

  const byId = new Map<string, IssueOutcomeSummary>();
  const row = (issueId: string) => {
    let entry = byId.get(issueId);
    if (!entry) {
      entry = { issueId, documents: 0, attachments: { images: 0, videos: 0, other: 0 }, workProducts: {}, changes: null };
      byId.set(issueId, entry);
    }
    return entry;
  };

  for (const doc of docRows) {
    const n = count(doc.n);
    if (n > 0) row(doc.issueId).documents = n;
  }
  for (const att of attachmentRows) {
    const images = count(att.images);
    const videos = count(att.videos);
    const total = count(att.total);
    if (total > 0) row(att.issueId).attachments = { images, videos, other: Math.max(0, total - images - videos) };
  }

  const prChanges = new Map<string, NonNullable<IssueOutcomeSummary["changes"]>>();
  const commitChanges = new Map<string, NonNullable<IssueOutcomeSummary["changes"]>>();
  for (const product of productRows) {
    // Every uploaded attachment is also registered as a Paperclip artifact.
    if (product.type === "artifact" && product.provider === "paperclip") continue;
    const entry = row(product.issueId);
    const type = product.type as IssueWorkProductType;
    entry.workProducts[type] = (entry.workProducts[type] ?? 0) + 1;
    if (type !== "pull_request" && type !== "commit") continue;
    const changedFiles = metadataCount(product.metadata, "changedFiles");
    if (changedFiles === 0) continue;
    const target = type === "pull_request" ? prChanges : commitChanges;
    const sum = target.get(product.issueId) ?? { changedFiles: 0, additions: 0, deletions: 0 };
    sum.changedFiles += changedFiles;
    sum.additions += metadataCount(product.metadata, "additions");
    sum.deletions += metadataCount(product.metadata, "deletions");
    target.set(product.issueId, sum);
  }
  // A pull request already contains its commits, so commits only count without one.
  for (const [issueId, changes] of commitChanges) row(issueId).changes = changes;
  for (const [issueId, changes] of prChanges) row(issueId).changes = changes;

  return ids.flatMap((id) => {
    const entry = byId.get(id);
    return entry ? [entry] : [];
  });
}
