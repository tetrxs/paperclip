import type { IssueOutcomeSummary, IssueWorkProductType } from "@paperclipai/shared";

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

// Order follows what a reader looks for first: written work, media, then delivery.
const WORK_PRODUCT_LABELS: Array<[IssueWorkProductType, string, string]> = [
  ["artifact", "artifact", "artifacts"],
  ["preview_url", "preview", "previews"],
  ["pull_request", "PR", "PRs"],
  ["commit", "commit", "commits"],
  ["branch", "branch", "branches"],
  ["runtime_service", "service", "services"],
];

/** Short phrases for a card footer, e.g. ["3 docs", "2 images", "1 PR", "4 files +120 −30"]. */
export function outcomeParts(summary: IssueOutcomeSummary | null | undefined): string[] {
  if (!summary) return [];
  const parts: string[] = [];
  const docs = summary.documents + (summary.workProducts.document ?? 0);
  if (docs > 0) parts.push(plural(docs, "doc", "docs"));
  const { images, videos, other } = summary.attachments;
  // Older servers do not send a PDF count; their PDFs stay under "attachments".
  const pdfs = summary.attachments.pdfs ?? 0;
  if (images > 0) parts.push(plural(images, "image", "images"));
  if (videos > 0) parts.push(plural(videos, "video", "videos"));
  if (pdfs > 0) parts.push(plural(pdfs, "PDF", "PDFs"));
  if (other > 0) parts.push(plural(other, "attachment", "attachments"));
  for (const [type, one, many] of WORK_PRODUCT_LABELS) {
    const n = summary.workProducts[type] ?? 0;
    if (n > 0) parts.push(plural(n, one, many));
  }
  if (summary.changes && summary.changes.changedFiles > 0) {
    const { changedFiles, additions, deletions } = summary.changes;
    parts.push(`${plural(changedFiles, "file", "files")} +${additions} −${deletions}`);
  }
  return parts;
}
