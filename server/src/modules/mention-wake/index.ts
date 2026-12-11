import type { Db } from "@paperclipai/db";
import { createPostgresMentionReader } from "./adapters/postgres.js";
import type { MentionWakePorts } from "./application/ports.js";
import { createHandleCommentCreated, type CommentCreatedEvent } from "./application/use-cases.js";
import { DEFAULT_LIMITS, type WakeLimits } from "./domain/policy.js";

export type { CommentCreatedEvent } from "./application/use-cases.js";
export { DEFAULT_LIMITS as MENTION_WAKE_DEFAULT_LIMITS } from "./domain/policy.js";
export { findMentionedAgentIds } from "./domain/parse.js";

/** What the module needs from the rest of the server; `app.ts` passes the real services. */
export interface MentionWakeHost {
  /** Starts a run for the agent with the prompt and without run coalescing; returns the run id or null when skipped. */
  wakeAgent(input: { agentId: string; companyId: string; prompt: string; authorAgentId: string | null }): Promise<string | null>;
  /** The denying permission when agent interaction settings forbid the mention, else null. */
  mentionDenied(input: { companyId: string; issueId: string; authorAgentId: string | null; targetAgentId: string }): Promise<string | null>;
  writeNotice(input: { issueId: string; body: string }): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}

export type MentionWakeDeps = {
  /** Overrides the Postgres reads; a test passes fakes. */
  reader?: Pick<MentionWakePorts, "readComment" | "readIssue" | "listAgents">;
  limits?: WakeLimits;
  now?: () => number;
};

/**
 * Composes mention wakes: an agent mentioned in a new issue comment gets its
 * own run and answers in the issue. `app.ts` feeds it `issue.comment.created`.
 */
export function createMentionWake(db: Db, host: MentionWakeHost, deps: MentionWakeDeps = {}) {
  const reader = deps.reader ?? createPostgresMentionReader(db);
  const handle = createHandleCommentCreated({
    ...reader,
    mentionDenied: host.mentionDenied,
    async wakeAgent(input) {
      const runId = await host.wakeAgent(input);
      if (!runId) throw new Error("Agent wakeup was skipped by heartbeat policy");
      return runId;
    },
    writeNotice: host.writeNotice,
    log: host.log,
    now: deps.now ?? Date.now,
  }, deps.limits ?? DEFAULT_LIMITS);
  return {
    onCommentCreated: (event: CommentCreatedEvent) => handle(event),
  };
}
