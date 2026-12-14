import { and, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { issueRelations, issues, type Db } from "@paperclipai/db";
import type { ChainNode } from "../domain/chain.js";

const CLOSED_STATUSES = ["done", "cancelled"];

export function createPostgresFlowCheckStore(db: Db) {
  return {
    /** Walks "blocks" relations from the start tasks towards their blockers, one query pair per link. */
    async loadChain(companyId: string, startIds: string[], maxDepth: number): Promise<Map<string, ChainNode>> {
      const nodes = new Map<string, ChainNode>();
      let frontier = [...new Set(startIds)];
      for (let depth = 0; depth <= maxDepth && frontier.length > 0; depth += 1) {
        const rows = await db.select({ id: issues.id, status: issues.status }).from(issues)
          .where(and(eq(issues.companyId, companyId), inArray(issues.id, frontier)));
        const edges = await db.select({ blockerId: issueRelations.issueId, dependentId: issueRelations.relatedIssueId })
          .from(issueRelations)
          .where(and(
            eq(issueRelations.companyId, companyId),
            eq(issueRelations.type, "blocks"),
            inArray(issueRelations.relatedIssueId, frontier),
          ));
        for (const row of rows) {
          nodes.set(row.id, {
            id: row.id,
            status: row.status,
            blockerIds: edges.filter((edge) => edge.dependentId === row.id).map((edge) => edge.blockerId),
          });
        }
        frontier = [...new Set(edges.map((edge) => edge.blockerId))].filter((id) => !nodes.has(id));
      }
      return nodes;
    },

    async listOpenIssuesOfAgent(companyId: string, agentId: string): Promise<string[]> {
      const rows = await db.select({ id: issues.id }).from(issues).where(and(
        eq(issues.companyId, companyId),
        eq(issues.assigneeAgentId, agentId),
        notInArray(issues.status, CLOSED_STATUSES),
        isNull(issues.hiddenAt),
      ));
      return rows.map((row) => row.id);
    },
  };
}
