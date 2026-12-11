// K1 from ADR 0001, decision 4: make Kanban the default task view as long as
// nobody has stored a view for a list. Uses the host's legacy localStorage key,
// which the host migrates into its current envelope. Never overwrites, never
// deletes. Remove this once Paperclip offers a default view setting (K3).

const LISTS = ["paperclip:issues-view", "paperclip:project-issues-view"] as const;
const BOARD = JSON.stringify({ viewMode: "board" });

type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;

const envelopeKey = (companyId: string, collectionKey: string) =>
  `paperclip:task-collection:v1:${encodeURIComponent(companyId)}:${encodeURIComponent(collectionKey)}`;

/** Returns the keys it wrote. */
export function applyKanbanDefault(storage: Storage, companyId: string): string[] {
  if (!companyId) return [];
  const written: string[] = [];
  for (const list of LISTS) {
    const legacyKey = `${list}:${companyId}`;
    try {
      if (storage.getItem(envelopeKey(companyId, list)) !== null) continue;
      if (storage.getItem(legacyKey) !== null) continue;
      storage.setItem(legacyKey, BOARD);
      written.push(legacyKey);
    } catch {
      // Storage is an enhancement only.
    }
  }
  return written;
}
