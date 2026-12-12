import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import { agents, federationLearnings, federationLinks, projects, type Db } from "@paperclipai/db";

/**
 * What an agent knows about its company's partners (linked Paperclips): who
 * they are under the name this side gave them, which of their agents it can
 * reach and how. Added to every task prompt, so "talk to Vincent" works
 * without a mention, and the partner is an option whenever a task touches
 * the shared project.
 */

export interface PartnerColleague { mention: string; name: string; title: string | null; description: string | null }
export interface PartnerFacts {
  name: string;
  status: string;
  projectId: string;
  projectName: string;
  peerCompanyName: string | null;
  peerProjectName: string | null;
  colleagues: PartnerColleague[];
  /** Their shared agents nobody here has added to the team yet. */
  notInTeam: string[];
  /** Our agents they can reach. */
  sharedWithThem: string[];
  companyId: string;
  /** Shared learnings, newest first; `local` were written on this side. */
  learnings: PartnerLearning[];
}
export interface PartnerLearning { text: string; authorName: string; origin: string }
/** Newest learnings per partner in a prompt. */
const LEARNINGS_IN_PROMPT = 12;

const MAX_PARTNERS = 10;

function line(colleague: PartnerColleague) {
  const parts = [colleague.title, colleague.description].filter(Boolean).join(". ");
  return `- @${colleague.mention}: ${colleague.name}${parts ? ` (${parts})` : ""}`;
}

export function formatPartnerGuidance(partners: PartnerFacts[], projectId: string | null): string | null {
  if (partners.length === 0) return null;
  const here = partners.filter((p) => p.projectId === projectId);
  const elsewhere = partners.filter((p) => p.projectId !== projectId).slice(0, MAX_PARTNERS);
  const lines: string[] = [];
  for (const partner of here) {
    const theirs = [partner.peerCompanyName && `their company: ${partner.peerCompanyName}`, partner.peerProjectName && `their project: ${partner.peerProjectName}`].filter(Boolean).join(", ");
    lines.push(`This project is shared with the partner "${partner.name}"${theirs ? ` (${theirs})` : ""}, another Paperclip. When someone says "${partner.name}", they mean this partner and its agents.`);
    if (partner.status === "paused") lines.push("The link is paused: messages wait until a person resumes it.");
    if (partner.colleagues.length > 0) {
      lines.push(`Their agents you can ask (mention them in a comment on this task; your message goes to ${partner.name} and their answer comes back here as a comment):`);
      lines.push(...partner.colleagues.map(line));
    } else {
      lines.push(`None of their agents is in your team yet, so you cannot write to ${partner.name} from here. Ask a person to add one on the project's Partners tab.`);
    }
    if (partner.notInTeam.length > 0) lines.push(`Also shared by them, not in your team yet: ${partner.notInTeam.join(", ")}.`);
    if (partner.sharedWithThem.length > 0) lines.push(`They can reach these agents of yours: ${partner.sharedWithThem.join(", ")}.`);
    lines.push("Only comments that mention one of them, and an answer to their latest message, leave this Paperclip; everything else stays here. Never send secrets, credentials or internal links. If the task would go better with their help or their view, ask them.");
    if (partner.learnings.length > 0) {
      lines.push(`Learnings shared with ${partner.name} (newest first, both sides read them):`);
      lines.push(...partner.learnings.slice(0, LEARNINGS_IN_PROMPT).map((l) => `- ${l.text.replace(/\s*\n\s*/g, " ")} (${l.authorName}, ${l.origin === "local" ? "here" : partner.name})`));
    } else {
      lines.push(`No learnings shared with ${partner.name} yet.`);
    }
    lines.push(`When you learn something ${partner.name}'s agents should know for their work too (a pitfall, a decision, a convention), share it in one or two sentences: POST /api/companies/${partner.companyId}/projects/${partner.projectId}/federation/learnings with {"text": "..."}. It reaches every agent on both sides in their next task and wakes nobody; ask them in a comment if you need an answer. No secrets.`);
  }
  if (elsewhere.length > 0) {
    if (here.length > 0) lines.push("");
    lines.push("Partners in other projects of this company (to talk to one, work in a task of that project and mention their agent there):");
    for (const partner of elsewhere) {
      const reach = partner.colleagues.map((c) => `@${c.mention}`).join(", ");
      const company = partner.peerCompanyName && partner.peerCompanyName !== partner.name ? ` (${partner.peerCompanyName})` : "";
      lines.push(`- "${partner.name}"${company} in project "${partner.projectName}"${reach ? `: ${reach}` : ": nobody in your team yet"}${partner.status === "paused" ? ", paused" : ""}`);
    }
  }
  return lines.join("\n");
}

export async function loadPartnerFacts(db: Db, companyId: string): Promise<PartnerFacts[]> {
  const links = await db.select().from(federationLinks)
    .where(and(eq(federationLinks.companyId, companyId), inArray(federationLinks.status, ["active", "paused"])));
  if (links.length === 0) return [];
  const projectRows = await db.select({ id: projects.id, name: projects.name }).from(projects)
    .where(inArray(projects.id, [...new Set(links.map((l) => l.projectId))]));
  const companyAgents = await db.select({ id: agents.id, name: agents.name, title: agents.title, capabilities: agents.capabilities, adapterType: agents.adapterType, adapterConfig: agents.adapterConfig })
    .from(agents).where(and(eq(agents.companyId, companyId), ne(agents.status, "terminated")));
  const learningRows = await db.select({ linkId: federationLearnings.linkId, text: federationLearnings.text, authorName: federationLearnings.authorName, origin: federationLearnings.origin })
    .from(federationLearnings)
    .where(and(inArray(federationLearnings.linkId, links.map((l) => l.id)), isNull(federationLearnings.removedAt)))
    .orderBy(desc(federationLearnings.createdAt))
    .limit(LEARNINGS_IN_PROMPT * links.length);
  return links.map((link) => {
    const standIns = companyAgents.filter((a) => a.adapterType === "federated" && (a.adapterConfig as Record<string, unknown> | null)?.linkId === link.id);
    const inTeam = new Set(standIns.map((a) => String((a.adapterConfig as Record<string, unknown>).remoteAgentId)));
    return {
      name: link.name,
      status: link.status,
      projectId: link.projectId,
      projectName: projectRows.find((p) => p.id === link.projectId)?.name ?? "",
      peerCompanyName: link.peerCompanyName,
      peerProjectName: link.peerProjectName,
      colleagues: standIns.map((a) => {
        const config = a.adapterConfig as Record<string, unknown>;
        return { mention: a.name, name: typeof config.remoteName === "string" ? config.remoteName : a.name, title: a.title, description: a.capabilities };
      }),
      notInTeam: (link.peerAgents ?? []).filter((p) => !inTeam.has(p.id)).map((p) => p.name),
      sharedWithThem: companyAgents.filter((a) => link.sharedAgentIds.includes(a.id)).map((a) => a.name),
      companyId,
      learnings: learningRows.filter((l) => l.linkId === link.id).slice(0, LEARNINGS_IN_PROMPT),
    };
  });
}

export async function loadPartnerGuidance(db: Db, input: { companyId: string; projectId: string | null }) {
  return formatPartnerGuidance(await loadPartnerFacts(db, input.companyId), input.projectId);
}
