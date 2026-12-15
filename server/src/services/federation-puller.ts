import type { FederationUseCases } from "../modules/federation/index.js";
import { logger } from "../middleware/logger.js";

/** An empty answer faster than this means the other side did not hold the fetch. */
const QUICK_EMPTY_MS = 1_000;
const QUICK_EMPTY_PAUSE_MS = 5_000;

/**
 * Wait after a failed fetch: 2 s, 4 s, then 5 s. Much shorter than the
 * delivery backoff because only this side can reconnect: when the other side
 * or the relay comes back, nothing else tells us, and a refused connection
 * costs next to nothing. Also used by the relay mailbox.
 */
export function fetchRetryDelayMs(failures: number) {
  return Math.min(2_000 * Math.max(1, failures), 5_000);
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done);
  });
}

/**
 * For links on which this Paperclip cannot be reached (behind a firewall):
 * one fetch loop per link keeps a request open at the other side, which
 * answers as soon as a message is queued. Loops run only while such a link is
 * active or paused; they stop on removal. Failures wait 2 s, 4 s, then 5 s.
 */
export function createFederationPuller(federation: FederationUseCases) {
  const loops = new Map<string, AbortController>();
  let stopped = false;
  let reconciling: Promise<void> | null = null;

  async function loop(linkId: string, controller: AbortController) {
    let failures = 0;
    try {
      while (!controller.signal.aborted) {
        const result = await federation.pullOnce(linkId).catch((error) => ({
          outcome: "failed" as const, messages: 0, elapsedMs: 0, error: error instanceof Error ? error.message : String(error),
        }));
        if (result.outcome === "stopped") break;
        if (result.outcome === "failed") {
          failures += 1;
          const wait = fetchRetryDelayMs(failures);
          logger.warn({ linkId, failures, waitMs: wait, reason: result.error }, "federation fetch failed");
          await sleep(wait, controller.signal);
          continue;
        }
        failures = 0;
        if (result.outcome === "empty" && result.elapsedMs < QUICK_EMPTY_MS) await sleep(QUICK_EMPTY_PAUSE_MS, controller.signal);
      }
    } finally {
      if (loops.get(linkId) === controller) loops.delete(linkId);
    }
  }

  async function syncLoops() {
    const wanted = new Set(await federation.pullingLinks());
    if (stopped) return;
    for (const [linkId, controller] of loops) {
      if (!wanted.has(linkId)) {
        controller.abort();
        loops.delete(linkId);
      }
    }
    for (const linkId of wanted) {
      if (loops.has(linkId)) continue;
      const controller = new AbortController();
      loops.set(linkId, controller);
      void loop(linkId, controller);
    }
  }

  return {
    /** Starts loops for new fetching links and stops those that are gone. */
    reconcile() {
      if (stopped) return Promise.resolve();
      const run = (reconciling ?? Promise.resolve()).then(syncLoops).catch((error) =>
        logger.warn({ err: error }, "federation fetch loops not updated"));
      reconciling = run;
      return run;
    },
    stop() {
      stopped = true;
      for (const controller of loops.values()) controller.abort();
      loops.clear();
    },
    /** Links with a running loop (for tests and diagnostics). */
    running() {
      return [...loops.keys()];
    },
  };
}

export type FederationPuller = ReturnType<typeof createFederationPuller>;
