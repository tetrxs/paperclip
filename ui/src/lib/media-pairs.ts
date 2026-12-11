/**
 * Finds two versions of the same image among a run's uploads so the thread can
 * show them side by side under one slider instead of as two separate tiles.
 *
 * Attachments carry no "replaces" link, so the pairing reads file names: two
 * files pair when their names differ only by a version marker standing as its
 * own word (separated by "-", "_", "." or a space): before/after,
 * vorher/nachher, old/new, alt/neu, or v1/v2/v3... With more than two numbered
 * versions the two newest are compared and the older ones stay plain images.
 */

type Marker = { family: "phase" | "version"; rank: number };

const PHASE_RANKS: Record<string, number> = {
  before: 0,
  vorher: 0,
  old: 0,
  alt: 0,
  after: 1,
  nachher: 1,
  new: 1,
  neu: 1,
};

const MARKER_RE = /(^|[-_. ])(before|after|vorher|nachher|old|new|alt|neu|v\d{1,3})(?=$|[-_. ])/gi;

interface Parsed<T> {
  item: T;
  index: number;
  key: string;
  marker: Marker;
}

function parse<T extends { filename: string }>(item: T, index: number): Parsed<T> | null {
  const name = item.filename.trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  if (dot <= 0) return null;
  const stem = name.slice(0, dot);
  const ext = name.slice(dot + 1);
  const matches = [...stem.matchAll(MARKER_RE)];
  // One marker only: "v1-before" is ambiguous, so it is left alone.
  if (matches.length !== 1) return null;
  const match = matches[0];
  const word = match[2];
  const marker: Marker = word.startsWith("v") && /^v\d+$/.test(word)
    ? { family: "version", rank: Number(word.slice(1)) }
    : { family: "phase", rank: PHASE_RANKS[word] };
  const start = match.index! + match[1].length;
  const key = `${marker.family}|${stem.slice(0, start)}*${stem.slice(start + word.length)}|${ext}`;
  return { item, index, key, marker };
}

export interface BeforeAfterPair<T> {
  before: T;
  after: T;
}

export function pairBeforeAfter<T extends { filename: string }>(
  images: readonly T[],
): { pairs: BeforeAfterPair<T>[]; rest: T[] } {
  const groups = new Map<string, Parsed<T>[]>();
  images.forEach((item, index) => {
    const parsed = parse(item, index);
    if (!parsed) return;
    const group = groups.get(parsed.key) ?? [];
    group.push(parsed);
    groups.set(parsed.key, group);
  });

  const paired = new Set<number>();
  const found: Array<BeforeAfterPair<T> & { at: number }> = [];
  for (const group of groups.values()) {
    const byRank = new Map<number, Parsed<T>>();
    for (const entry of group) {
      // A second upload of the same version makes the pair unclear; skip the group.
      if (byRank.has(entry.marker.rank)) {
        byRank.clear();
        break;
      }
      byRank.set(entry.marker.rank, entry);
    }
    if (byRank.size < 2) continue;
    const ordered = [...byRank.values()].sort((a, b) => a.marker.rank - b.marker.rank);
    const before = ordered[ordered.length - 2];
    const after = ordered[ordered.length - 1];
    paired.add(before.index);
    paired.add(after.index);
    found.push({ before: before.item, after: after.item, at: Math.min(before.index, after.index) });
  }

  found.sort((a, b) => a.at - b.at);
  return {
    pairs: found.map(({ before, after }) => ({ before, after })),
    rest: images.filter((_, index) => !paired.has(index)),
  };
}
