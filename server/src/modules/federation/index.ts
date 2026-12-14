import type { Db } from "@paperclipai/db";
import { createPostgresFederationStore } from "./adapters/postgres.js";
import type { FederationHost, FederationStore } from "./application/ports.js";
import { createFederationUseCases } from "./application/use-cases.js";

export type { FederationHost, IssueSnapshot, CommentSnapshot, AttachmentFile, StandIn } from "./application/ports.js";
export { FederationError, type FederationUseCases, type WireMessage, type PairRequest, type PullOutcome } from "./application/use-cases.js";
export { FEDERATION_MAX_HOPS, FEDERATION_MAX_TEXT, FEDERATION_MAX_ATTACHMENT_BYTES, isAllowedPeerUrl, retryDelayMs, FEDERATION_PULL_HOLD_MS } from "./domain/federation.js";

/**
 * Federation: one project of this Paperclip paired with a project of another
 * Paperclip. Agents talk across the pair through stand-in agents; only
 * messages (text, links, files) travel, signed per link.
 * `app.ts` passes the host and feeds `issue.comment.created`.
 */
export function createFederation(db: Db, host: FederationHost, deps: { store?: FederationStore; pullHoldMs?: number; fallbackRelayUrl?: string | null; publicBaseUrl?: string | null } = {}) {
  return createFederationUseCases(deps.store ?? createPostgresFederationStore(db), host, {
    pullHoldMs: deps.pullHoldMs,
    fallbackRelayUrl: deps.fallbackRelayUrl,
    publicBaseUrl: deps.publicBaseUrl,
  });
}
