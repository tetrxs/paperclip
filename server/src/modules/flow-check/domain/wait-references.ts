/**
 * Words that say a task waits for another one ("nach WEB-26", "after WEB-26",
 * "blocked by #26"). A plain mention ("siehe WEB-26", "follow-up to WEB-26")
 * is not a wait.
 */
const WAIT_WORDS = [
  "nach", "after", "blocked by", "blocked on", "waits? (?:for|on)", "waiting (?:for|on)",
  "wartet auf", "sobald", "once", "depends on", "abhängig von", "hängt ab von", "erst wenn",
];

/**
 * The tasks of this company that the text says it waits for, as identifiers
 * (`WEB-26`), each once, in order. `#26` counts as a task of this company.
 * A list after the wait word ("after WEB-26 and WEB-27") counts whole.
 */
export function findWaitReferences(text: string | null | undefined, identifierPrefix: string): string[] {
  if (!text) return [];
  const prefix = identifierPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const ref = `(?:${prefix}-|#)(\\d+)`;
  const list = `${ref}(?:\\s*(?:,|and|und|&|or|oder)\\s*${ref})*`;
  const pattern = new RegExp(`(?:^|[^\\p{L}])(?:${WAIT_WORDS.join("|")})\\s+(${list})`, "giu");
  const found: string[] = [];
  for (const match of text.matchAll(pattern)) {
    for (const number of match[1].matchAll(new RegExp(ref, "gi"))) {
      const identifier = `${identifierPrefix.toUpperCase()}-${number[1]}`;
      if (!found.includes(identifier)) found.push(identifier);
    }
  }
  return found;
}

/** Whether the text says it waits for any task ("nach X-1", "after #3"), before any lookup. */
export function hasWaitReference(text: string | null | undefined): boolean {
  if (!text) return false;
  return new RegExp(`(?:^|[^\\p{L}])(?:${WAIT_WORDS.join("|")})\\s+(?:\\p{L}[\\p{L}\\d]*-|#)\\d+`, "iu").test(text);
}
