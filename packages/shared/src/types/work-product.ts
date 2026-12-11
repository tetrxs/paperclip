export type IssueWorkProductType =
  | "preview_url"
  | "runtime_service"
  | "pull_request"
  | "branch"
  | "commit"
  | "artifact"
  | "document";

export type IssueWorkProductProvider =
  | "paperclip"
  | "github"
  | "vercel"
  | "s3"
  | "custom";

export type IssueWorkProductStatus =
  | "active"
  | "ready_for_review"
  | "approved"
  | "changes_requested"
  | "merged"
  | "closed"
  | "failed"
  | "archived"
  | "draft";

export type IssueWorkProductReviewState =
  | "none"
  | "needs_board_review"
  | "approved"
  | "changes_requested";

export interface IssueWorkProduct {
  id: string;
  companyId: string;
  projectId: string | null;
  issueId: string;
  executionWorkspaceId: string | null;
  runtimeServiceId: string | null;
  type: IssueWorkProductType;
  provider: IssueWorkProductProvider | string;
  externalId: string | null;
  title: string;
  url: string | null;
  status: IssueWorkProductStatus | string;
  reviewState: IssueWorkProductReviewState;
  isPrimary: boolean;
  healthStatus: "unknown" | "healthy" | "unhealthy";
  summary: string | null;
  metadata: Record<string, unknown> | null;
  sourceTrust?: import("../trust-policy.js").SourceTrustMetadata | null;
  createdByRunId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AttachmentArtifactWorkProductMetadata {
  attachmentId: string;
  contentType: string;
  byteSize: number;
  contentPath: string;
  openPath: string;
  downloadPath: string;
  originalFilename?: string | null;
}

export type PullRequestWorkProductState = "open" | "draft" | "merged" | "closed";

export interface PullRequestWorkProductMetadata {
  repo: string;
  number: number;
  baseRef: string;
  headRef: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  state: PullRequestWorkProductState;
  draft: boolean;
}

export interface CommitWorkProductMetadata {
  repo: string;
  sha: string;
  branch: string;
  additions: number;
  deletions: number;
  changedFiles: number;
}

/** What one issue has produced, summarized for cards and lists. */
export interface IssueOutcomeSummary {
  issueId: string;
  /** Issue documents written for the task, excluding system documents. */
  documents: number;
  attachments: { images: number; videos: number; pdfs: number; other: number };
  /** Work products by type, excluding archived ones and attachment artifacts. */
  workProducts: Partial<Record<IssueWorkProductType, number>>;
  /** Changed files reported by pull requests (or commits when there is no PR). */
  changes: { changedFiles: number; additions: number; deletions: number } | null;
  /** Pending or revision-requested approvals linked to the issue, oldest first. Only filled for board users. */
  pendingApprovalIds: string[];
}
