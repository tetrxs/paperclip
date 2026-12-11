export interface MentionableAgent {
  id: string;
  name: string;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const STRUCTURED_MENTION = new RegExp(`\\]\\(agent://(${UUID})(?:\\?[^)]*)?\\)`, "gi");

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Code blocks and inline code never contain real mentions. */
export function stripCode(body: string | null | undefined): string {
  return String(body ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");
}

/**
 * Finds the agents a comment mentions.
 *
 * - Paperclip format `[@Name](agent://<uuid>)`, shown as a chip in the UI.
 * - Plain `@Name`, only for agent names that are unique in the company, never
 *   inside e-mail addresses, paths, longer words or code.
 *
 * Returns agent ids without duplicates, in order of first appearance.
 */
export function findMentionedAgentIds(
  body: string | null | undefined,
  agents: readonly MentionableAgent[],
): string[] {
  const text = stripCode(body);
  const idByLowerId = new Map(agents.map((agent) => [agent.id.toLowerCase(), agent.id]));
  const hits: Array<{ position: number; id: string }> = [];
  const claimed: Array<[number, number]> = [];
  const isFree = (start: number, end: number) =>
    !claimed.some(([claimedStart, claimedEnd]) => start < claimedEnd && end > claimedStart);

  for (const match of text.matchAll(STRUCTURED_MENTION)) {
    const index = match.index ?? 0;
    const bracket = text.lastIndexOf("[", index);
    const start = bracket >= 0 ? bracket : index;
    claimed.push([start, index + match[0].length]);
    const id = idByLowerId.get(match[1].toLowerCase());
    if (id) hits.push({ position: start, id });
  }

  const nameCounts = new Map<string, number>();
  for (const agent of agents) {
    const key = agent.name.trim().toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }
  const uniqueNamesLongestFirst = agents
    .filter((agent) => agent.name.trim() && nameCounts.get(agent.name.trim().toLowerCase()) === 1)
    .sort((left, right) => right.name.trim().length - left.name.trim().length);

  for (const agent of uniqueNamesLongestFirst) {
    const pattern = new RegExp(`(^|[^\\w@.\\-/])(@${escapeRegExp(agent.name.trim())})(?![\\w-])`, "gi");
    for (const match of text.matchAll(pattern)) {
      const start = (match.index ?? 0) + match[1].length;
      const end = start + match[2].length;
      if (!isFree(start, end)) continue;
      claimed.push([start, end]);
      hits.push({ position: start, id: agent.id });
    }
  }

  hits.sort((left, right) => left.position - right.position);
  const found: string[] = [];
  for (const hit of hits) if (!found.includes(hit.id)) found.push(hit.id);
  return found;
}
