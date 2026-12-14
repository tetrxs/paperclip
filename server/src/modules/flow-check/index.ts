import type { Db } from "@paperclipai/db";
import { createPostgresFlowCheckStore } from "./adapters/postgres.js";
import type { EndLinkRepairOutcome, FlowCheckPorts } from "./application/ports.js";
import { createFlowCheck as createFlowCheckUseCases } from "./application/use-cases.js";

export type { AgentStatusChangedEvent, IssueStalledEvent } from "./application/use-cases.js";
export type { EndLinkRepairOutcome } from "./application/ports.js";
export { findEndLinks, type ChainNode } from "./domain/chain.js";

/** What the module needs from the rest of the server; `app.ts` passes the real services. */
export interface FlowCheckHost {
  repairEndLink(input: { companyId: string; issueId: string }): Promise<EndLinkRepairOutcome>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}

export type FlowCheckDeps = {
  /** Overrides the Postgres store; a test passes fakes. */
  store?: Pick<FlowCheckPorts, "loadChain" | "listOpenIssuesOfAgent">;
};

type DomainEvent = {
  eventType: string;
  companyId?: string | null;
  entityId?: string | null;
  entityType?: string | null;
  actorType?: string | null;
  payload?: unknown;
};

/**
 * Composes the chain check: when recovery blocks a task or an agent becomes
 * unreachable, the chains it belongs to are checked at once and repaired at
 * their end links. `app.ts` feeds it domain events.
 */
export function createFlowCheck(db: Db, host: FlowCheckHost, deps: FlowCheckDeps = {}) {
  const store = deps.store ?? createPostgresFlowCheckStore(db);
  const check = createFlowCheckUseCases({ ...store, repairEndLink: host.repairEndLink, log: host.log });
  return {
    onIssueStalled: check.onIssueStalled,
    onAgentStatusChanged: check.onAgentStatusChanged,
    /** Routes a core domain event to the matching check; other events are ignored. */
    onDomainEvent(event: DomainEvent) {
      const companyId = event.companyId ?? null;
      const entityId = event.entityId ?? null;
      if (!companyId || !entityId) return;
      const payload = (event.payload && typeof event.payload === "object" ? event.payload : {}) as Record<string, unknown>;
      // Recovery blocks a task when its owner cannot go on; that is the moment the gap arises.
      if (event.eventType === "issue.updated" && event.actorType === "system" && payload.status === "blocked") {
        return check.onIssueStalled({ companyId, issueId: entityId });
      }
      // The repair itself reads whether the owner is reachable, so any status change is checked.
      if (event.eventType === "agent.status_changed") {
        return check.onAgentStatusChanged({ companyId, agentId: entityId });
      }
    },
  };
}

export { findWaitReferences, hasWaitReference } from "./domain/wait-references.js";
