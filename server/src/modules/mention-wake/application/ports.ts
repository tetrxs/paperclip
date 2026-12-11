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
  assigneeAgentId: string | null;
}

export interface MentionAgent {
  id: string;
  name: string;
  status: string;
}

export interface MentionWakePorts {
  readComment(commentId: string): Promise<MentionComment | null>;
  readIssue(issueId: string): Promise<MentionIssue | null>;
  listAgents(companyId: string): Promise<MentionAgent[]>;
  /** Null when the company's agent interaction settings forbid the mention. */
  mentionDenied(input: { companyId: string; issueId: string; authorAgentId: string | null; targetAgentId: string }): Promise<string | null>;
  /** Wakes the agent in its own run with the prompt; returns the run id. */
  wakeAgent(input: { agentId: string; companyId: string; prompt: string; authorAgentId: string | null }): Promise<string>;
  writeNotice(input: { issueId: string; body: string }): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
  now(): number;
}
