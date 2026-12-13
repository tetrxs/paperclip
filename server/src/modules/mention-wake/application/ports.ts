import type { ExchangeRow } from "../domain/policy.js";

export interface MentionComment {
  id: string;
  issueId: string;
  body: string;
  authorAgentId: string | null;
  authorUserId: string | null;
}

export interface MentionIssue {
  id: string;
  companyId: string;
  identifier: string | null;
  title: string;
  status: string;
  assigneeAgentId: string | null;
}

export interface MentionAgent {
  id: string;
  name: string;
  status: string;
  reportsTo: string | null;
}

export type MentionDeliveryStatus = "deferred" | "delivered" | "denied" | "skipped" | "failed";

export interface NewMentionDelivery {
  companyId: string;
  issueId: string;
  agentId: string;
  commentId: string | null;
  authorAgentId: string | null;
  authorUserId: string | null;
  status: MentionDeliveryStatus;
  reason: string;
  issueStatus: string;
}

export interface DeferredMention {
  id: string;
  commentId: string | null;
}

export interface MentionWakePorts {
  readComment(commentId: string): Promise<MentionComment | null>;
  readIssue(issueId: string): Promise<MentionIssue | null>;
  listAgents(companyId: string): Promise<MentionAgent[]>;
  /** Null when the company's agent interaction settings forbid the mention. */
  mentionDenied(input: { companyId: string; issueId: string; authorAgentId: string | null; targetAgentId: string }): Promise<string | null>;
  /** Agents with a queued or running mention run on the issue, or a mention wake Paperclip still holds for it. */
  listBusyAgents(issueId: string): Promise<Set<string>>;
  /** Delivery rows of the issue after the last comment by a person, newest first. */
  listExchangeRows(issueId: string): Promise<ExchangeRow[]>;
  recordDeliveries(rows: NewMentionDelivery[]): Promise<string[]>;
  /** `runId` is null while Paperclip holds the wake until the current run on the issue ends. */
  markDelivered(ids: string[], runId: string | null): Promise<void>;
  markFailed(ids: string[], detail: string): Promise<void>;
  listDeferred(issueId: string, agentId: string): Promise<DeferredMention[]>;
  /** The issue and agent a mention run was started for, by its run id. */
  findDeliveryByRun(runId: string): Promise<{ companyId: string; issueId: string; agentId: string } | null>;
  /**
   * Hands the wake to Paperclip: a run for the agent bound to the issue (no checkout).
   * Returns the run id, or null when Paperclip holds the wake until the current run on
   * the issue ends; that run carries the delivery ids. Throws when the wake was refused.
   */
  wakeAgent(input: {
    agentId: string;
    companyId: string;
    issueId: string | null;
    prompt: string;
    authorAgentId: string | null;
    deliveryIds: string[];
  }): Promise<string | null>;
  writeNotice(input: { issueId: string; body: string }): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}
