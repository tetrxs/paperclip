import { and, eq, inArray, notInArray } from "drizzle-orm";
import { companies, issues, type Db } from "@paperclipai/db";
import { findWaitReferences, hasWaitReference } from "../modules/flow-check/index.js";
import { unprocessable } from "../errors.js";

export type UnlinkedWaitReference = { id: string; identifier: string };

/**
 * Open tasks of the company that a new task's text says it waits for
 * ("nach WEB-26") without naming them in `blockedByIssueIds`. Waiting that is
 * only text wakes nobody when the other task is done.
 */
export async function unlinkedWaitReferences(db: Db, input: {
  companyId: string;
  texts: Array<string | null | undefined>;
  blockedByIssueIds: readonly string[] | undefined;
}): Promise<UnlinkedWaitReference[]> {
  if (!input.texts.some(hasWaitReference)) return [];
  const [company] = await db.select({ issuePrefix: companies.issuePrefix }).from(companies)
    .where(eq(companies.id, input.companyId)).limit(1);
  if (!company?.issuePrefix) return [];
  const identifiers = [...new Set(input.texts.flatMap((text) => findWaitReferences(text, company.issuePrefix)))];
  if (identifiers.length === 0) return [];
  const open = await db.select({ id: issues.id, identifier: issues.identifier }).from(issues).where(and(
    eq(issues.companyId, input.companyId),
    inArray(issues.identifier, identifiers),
    notInArray(issues.status, ["done", "cancelled"]),
  ));
  const linked = new Set(input.blockedByIssueIds ?? []);
  return open
    .filter((row): row is UnlinkedWaitReference => Boolean(row.identifier) && !linked.has(row.id))
    .sort((a, b) => identifiers.indexOf(a.identifier) - identifiers.indexOf(b.identifier));
}

/**
 * Rejects a task an agent creates when its text waits for an open task it is
 * not linked to, and says how to link it. People and closed tasks pass.
 */
export async function assertWaitReferencesLinked(db: Db, input: {
  actorType: string;
  companyId: string;
  status?: string | null;
  texts: Array<string | null | undefined>;
  blockedByIssueIds: readonly string[] | undefined;
}): Promise<void> {
  if (input.actorType !== "agent" || ["done", "cancelled"].includes(input.status ?? "")) return;
  const unlinked = await unlinkedWaitReferences(db, input);
  if (unlinked.length === 0) return;
  const one = unlinked.length === 1;
  throw unprocessable(
    `The task says it waits for ${unlinked.map((ref) => ref.identifier).join(", ")}, but is not linked to ${one ? "it" : "them"}. ` +
    `Send blockedByIssueIds with ${unlinked.map((ref) => ref.id).join(", ")} so the task starts when ${one ? "it is" : "they are"} done, ` +
    "or drop the wait from the text.",
    { code: "issue_wait_reference_unlinked", references: unlinked },
  );
}
