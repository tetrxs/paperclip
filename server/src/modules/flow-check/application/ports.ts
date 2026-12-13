import type { ChainNode } from "../domain/chain.js";

export type EndLinkRepairOutcome =
  | "handed_to_manager"
  | "owner_reachable"
  | "nobody_waits"
  | "already_with_manager"
  | "manager_unavailable"
  | "skipped";

export interface FlowCheckPorts {
  /** The open tasks reachable from the start tasks over "blocks" relations, up to `maxDepth` links. */
  loadChain(companyId: string, startIds: string[], maxDepth: number): Promise<Map<string, ChainNode>>;
  listOpenIssuesOfAgent(companyId: string, agentId: string): Promise<string[]>;
  /** Gives the end link a reachable next actor when its owner is unreachable and someone waits on it. */
  repairEndLink(input: { companyId: string; issueId: string }): Promise<EndLinkRepairOutcome>;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}
