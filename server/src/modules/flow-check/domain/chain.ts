/**
 * Chains of waiting tasks. A task waits on its open blockers; the end link of a
 * chain is an open task that waits on no open blocker. Only an end link can move
 * the chain forward, so Paperclip repairs there and not at every waiting link.
 *
 * Pure: the caller loads the graph.
 */
export type ChainNode = { id: string; status: string; blockerIds: string[] };

export const DEFAULT_CHAIN_DEPTH = 20;

const CLOSED = new Set(["done", "cancelled"]);

export function isOpenTask(node: ChainNode | undefined): node is ChainNode {
  return Boolean(node && !CLOSED.has(node.status));
}

/**
 * The end links reached from the start tasks by following open blockers.
 * Cycle-safe; a chain deeper than `maxDepth` yields no end link for that branch.
 */
export function findEndLinks(
  startIds: readonly string[],
  nodes: ReadonlyMap<string, ChainNode>,
  maxDepth = DEFAULT_CHAIN_DEPTH,
): string[] {
  const endLinks = new Set<string>();
  const visit = (id: string, depth: number, path: Set<string>) => {
    const node = nodes.get(id);
    if (!isOpenTask(node) || path.has(id) || depth > maxDepth) return;
    const openBlockers = node.blockerIds.filter((blockerId) => isOpenTask(nodes.get(blockerId)));
    if (openBlockers.length === 0) {
      endLinks.add(id);
      return;
    }
    path.add(id);
    for (const blockerId of openBlockers) visit(blockerId, depth + 1, path);
    path.delete(id);
  };
  for (const id of startIds) visit(id, 0, new Set());
  return [...endLinks];
}
