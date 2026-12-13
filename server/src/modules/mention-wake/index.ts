import type { Db } from "@paperclipai/db";
import { createPostgresMentionStore } from "./adapters/postgres.js";
import type { MentionWakePorts } from "./application/ports.js";
import { createMentionWake as createMentionWakeUseCases, type CommentCreatedEvent, type RunEndedEvent } from "./application/use-cases.js";
import { DEFAULT_LIMITS, type WakeLimits } from "./domain/policy.js";

export type { CommentCreatedEvent, RunEndedEvent } from "./application/use-cases.js";
export { DEFAULT_LIMITS as MENTION_WAKE_DEFAULT_LIMITS } from "./domain/policy.js";
export { findMentionedAgentIds } from "./domain/parse.js";
export { MENTION_PROMPT_HEADER_PREFIX } from "./domain/prompt.js";

/** What the module needs from the rest of the server; `app.ts` passes the real services. */
export interface MentionWakeHost {
  /**
   * Starts a run for the agent with the prompt and without run coalescing,
   * bound to the issue when `issueId` is set; returns the run id, or null when
   * Paperclip did not start a run now (held behind the issue's run, or skipped).
   */
  wakeAgent(input: {
    agentId: string;
    companyId: string;
    issueId: string | null;
    prompt: string;
    authorAgentId: string | null;
    deliveryIds: string[];
  }): Promise<string | null>;
  /** The denying permission when agent interaction settings forbid the mention, else null. */
  mentionDenied(input: { companyId: string; issueId: string; authorAgentId: string | null; targetAgentId: string }): Promise<string | null>;
  writeNotice(input: { issueId: string; body: string }): Promise<void>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}

type MentionWakeStoreExtras = {
  /** True when Paperclip holds a wake for the delivery until the current run on its issue ends. */
  isWakeHeld(agentId: string, deliveryId: string): Promise<boolean>;
};

export type MentionWakeDeps = {
  /** Overrides the Postgres store; a test passes fakes. */
  store?: Omit<MentionWakePorts, "mentionDenied" | "wakeAgent" | "writeNotice" | "log"> & MentionWakeStoreExtras;
  limits?: WakeLimits;
};

/**
 * Composes mention wakes: an agent mentioned in a new issue comment gets its
 * own run on that issue and answers there. `app.ts` feeds it
 * `issue.comment.created` and the end of runs (`agent.run.*`).
 */
export function createMentionWake(db: Db, host: MentionWakeHost, deps: MentionWakeDeps = {}) {
  const store = deps.store ?? createPostgresMentionStore(db);
  const wake = createMentionWakeUseCases({
    ...store,
    mentionDenied: host.mentionDenied,
    async wakeAgent(input) {
      const runId = await host.wakeAgent(input);
      if (runId) return runId;
      // Held: Paperclip starts the run when the current run on the issue ends.
      if (input.deliveryIds[0] && await store.isWakeHeld(input.agentId, input.deliveryIds[0])) return null;
      throw new Error("Agent wakeup was skipped by heartbeat policy");
    },
    writeNotice: host.writeNotice,
    log: host.log,
  }, deps.limits ?? DEFAULT_LIMITS);
  return {
    onCommentCreated: (event: CommentCreatedEvent) => wake.onCommentCreated(event),
    onRunEnded: (event: RunEndedEvent) => wake.onRunEnded(event),
  };
}
