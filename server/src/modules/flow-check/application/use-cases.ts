import { DEFAULT_CHAIN_DEPTH, findEndLinks } from "../domain/chain.js";
import type { FlowCheckPorts } from "./ports.js";

export type IssueStalledEvent = { companyId: string; issueId: string };
export type AgentStatusChangedEvent = { companyId: string; agentId: string };

/**
 * Checks a waiting chain the moment one of its links stalls or an owner becomes
 * unreachable, and repairs it at its end link: only there can the chain move.
 */
export function createFlowCheck(ports: FlowCheckPorts, maxDepth = DEFAULT_CHAIN_DEPTH) {
  async function repairAll(companyId: string, endLinks: string[], trigger: string) {
    for (const issueId of endLinks) {
      try {
        const outcome = await ports.repairEndLink({ companyId, issueId });
        if (outcome === "handed_to_manager" || outcome === "manager_unavailable") {
          ports.log("info", "flow check repaired end link", { companyId, issueId, outcome, trigger });
        }
      } catch (err) {
        ports.log("warn", "flow check repair failed", { companyId, issueId, trigger, err });
      }
    }
  }

  return {
    async onIssueStalled(event: IssueStalledEvent) {
      const nodes = await ports.loadChain(event.companyId, [event.issueId], maxDepth);
      await repairAll(event.companyId, findEndLinks([event.issueId], nodes, maxDepth), "issue_stalled");
    },
    async onAgentStatusChanged(event: AgentStatusChangedEvent) {
      const own = await ports.listOpenIssuesOfAgent(event.companyId, event.agentId);
      if (own.length === 0) return;
      const nodes = await ports.loadChain(event.companyId, own, maxDepth);
      const ownSet = new Set(own);
      const endLinks = findEndLinks(own, nodes, maxDepth).filter((id) => ownSet.has(id));
      await repairAll(event.companyId, endLinks, "agent_status_changed");
    },
  };
}
