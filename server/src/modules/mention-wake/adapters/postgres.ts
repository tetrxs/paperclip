import { and, eq } from "drizzle-orm";
import { agents, issueComments, issues, type Db } from "@paperclipai/db";
import type { MentionAgent, MentionComment, MentionIssue } from "../application/ports.js";

export function createPostgresMentionReader(db: Db) {
  return {
    async readComment(commentId: string): Promise<MentionComment | null> {
      const [row] = await db
        .select({
          id: issueComments.id,
          issueId: issueComments.issueId,
          body: issueComments.body,
          authorAgentId: issueComments.authorAgentId,
          authorUserId: issueComments.authorUserId,
        })
        .from(issueComments)
        .where(eq(issueComments.id, commentId))
        .limit(1);
      return row ?? null;
    },
    async readIssue(issueId: string): Promise<MentionIssue | null> {
      const [row] = await db
        .select({
          id: issues.id,
          companyId: issues.companyId,
          identifier: issues.identifier,
          title: issues.title,
          assigneeAgentId: issues.assigneeAgentId,
        })
        .from(issues)
        .where(eq(issues.id, issueId))
        .limit(1);
      return row ?? null;
    },
    async listAgents(companyId: string): Promise<MentionAgent[]> {
      return db
        .select({ id: agents.id, name: agents.name, status: agents.status })
        .from(agents)
        .where(and(eq(agents.companyId, companyId)));
    },
  };
}
