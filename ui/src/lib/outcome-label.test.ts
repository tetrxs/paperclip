import { describe, expect, it } from "vitest";
import type { IssueOutcomeSummary } from "@paperclipai/shared";
import { outcomeParts } from "./outcome-label";

const base: IssueOutcomeSummary = {
  issueId: "i1",
  documents: 0,
  attachments: { images: 0, videos: 0, pdfs: 0, other: 0 },
  workProducts: {},
  changes: null,
  pendingApprovalIds: [],
};

describe("outcomeParts", () => {
  it("summarizes a social media task without file changes", () => {
    expect(outcomeParts({
      ...base,
      documents: 3,
      attachments: { images: 2, videos: 1, pdfs: 0, other: 0 },
      workProducts: { preview_url: 1 },
    })).toEqual(["3 docs", "2 images", "1 video", "1 preview"]);
  });

  it("summarizes a code task with a pull request and changed files", () => {
    expect(outcomeParts({
      ...base,
      workProducts: { pull_request: 1, commit: 2 },
      changes: { changedFiles: 4, additions: 120, deletions: 30 },
    })).toEqual(["1 PR", "2 commits", "4 files +120 −30"]);
  });

  it("folds document work products into the document count and names other attachments", () => {
    expect(outcomeParts({
      ...base,
      documents: 1,
      attachments: { images: 0, videos: 0, pdfs: 0, other: 1 },
      workProducts: { document: 1, artifact: 2, branch: 1, runtime_service: 1 },
    })).toEqual(["2 docs", "1 attachment", "2 artifacts", "1 branch", "1 service"]);
  });

  it("names PDFs on their own", () => {
    expect(outcomeParts({ ...base, attachments: { images: 1, videos: 0, pdfs: 2, other: 1 } }))
      .toEqual(["1 image", "2 PDFs", "1 attachment"]);
    expect(outcomeParts({ ...base, attachments: { images: 0, videos: 0, pdfs: 1, other: 0 } })).toEqual(["1 PDF"]);
  });

  it("returns nothing for an empty or missing summary", () => {
    expect(outcomeParts(base)).toEqual([]);
    expect(outcomeParts(undefined)).toEqual([]);
  });

  it("keeps a single changed file singular", () => {
    expect(outcomeParts({ ...base, workProducts: { commit: 1 }, changes: { changedFiles: 1, additions: 2, deletions: 0 } }))
      .toEqual(["1 commit", "1 file +2 −0"]);
  });
});
