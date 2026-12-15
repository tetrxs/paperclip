import type { FederationUseCases } from "../modules/federation/index.js";
import { logger } from "../middleware/logger.js";
import { RELAY_KEY_HEADER } from "./federation-relay.js";

/** Longer than the relay holds a poll (25 s), so an idle poll ends at the relay, not here. */
const POLL_TIMEOUT_MS = 40_000;
const REPLY_TIMEOUT_MS = 60_000;

/**
 * Pause between tries while the relay does not answer: short, since a try at
 * a relay that is down costs one refused connection, and the partner's
 * messages wait until this side is back at the relay.
 */
export function mailboxRetryDelayMs(failures: number) {
  return Math.min(2_000 * Math.max(1, failures), 5_000);
}

type RelayedRequest = { id: string; path: string; headers: Record<string, string>; body: string };
type Mailbox = Awaited<ReturnType<FederationUseCases["relayMailboxes"]>>[number];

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
 * For invites and links whose address is a relay mailbox (this Paperclip
 * cannot be reached at all): one loop per mailbox keeps a poll open at the
 * relay, handles each request it gets like a request on our own federation
 * endpoints and posts the answer back. Requests are handled side by side,
 * since a fetch from the other side is held for up to 25 s.
 */
export function createFederationRelayMailbox(
  federation: FederationUseCases,
  deps: { fetch?: typeof fetch; retryDelayMs?: (failures: number) => number } = {},
) {
  const doFetch = deps.fetch ?? fetch;
  const retryDelayMs = deps.retryDelayMs ?? mailboxRetryDelayMs;
  const loops = new Map<string, { controller: AbortController; signature: string }>();
  let stopped = false;
  let reconciling: Promise<void> | null = null;

  async function answer(mailbox: Mailbox, request: RelayedRequest, signal: AbortSignal) {
    const result = await federation.handleRelayed(request.path, request.headers, request.body, signal);
    await doFetch(`${mailbox.relayUrl}/relay/v1/reply/${encodeURIComponent(request.id)}`, {
      method: "POST",
      headers: { "content-type": "application/json", [RELAY_KEY_HEADER]: mailbox.key },
      body: JSON.stringify(result),
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(REPLY_TIMEOUT_MS)]),
    }).catch((error) => logger.warn({ linkId: mailbox.linkId, reason: String(error) }, "federation relay answer not delivered"));
  }

  async function loop(mailbox: Mailbox, controller: AbortController) {
    let failures = 0;
    let clear = false;
    const signal = controller.signal;
    try {
      while (!signal.aborted) {
        let requests: RelayedRequest[];
        try {
          // At start and after failures, ask without being held: the relay answers
          // at once, so the link and the partner learn right away that it is back.
          const quick = clear ? "" : "?wait=0";
          const response = await doFetch(`${mailbox.relayUrl}/relay/v1/poll/${mailbox.mailbox}${quick}`, {
            method: "POST",
            headers: { [RELAY_KEY_HEADER]: mailbox.key },
            redirect: "error",
            signal: AbortSignal.any([signal, AbortSignal.timeout(POLL_TIMEOUT_MS)]),
          });
          if (!response.ok) throw new Error(`relay answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
          requests = ((await response.json()) as { requests?: RelayedRequest[] }).requests ?? [];
        } catch (error) {
          if (signal.aborted) break;
          failures += 1;
          const wait = retryDelayMs(failures);
          const reason = error instanceof Error ? error.message : String(error);
          logger.warn({ linkId: mailbox.linkId, relay: mailbox.relayUrl, failures, waitMs: wait, reason }, "federation relay mailbox not reached");
          clear = false;
          await federation.relayMailboxResult(mailbox.linkId, reason).catch(() => undefined);
          await sleep(wait, signal);
          continue;
        }
        // The first answer after start or after failures clears an old note about the relay.
        if (!clear) await federation.relayMailboxResult(mailbox.linkId, null).catch(() => undefined);
        clear = true;
        failures = 0;
        for (const request of requests) void answer(mailbox, request, signal);
      }
    } finally {
      if (loops.get(mailbox.linkId)?.controller === controller) loops.delete(mailbox.linkId);
    }
  }

  async function syncLoops() {
    const wanted = new Map((await federation.relayMailboxes()).map((m) => [m.linkId, m]));
    if (stopped) return;
    for (const [linkId, running] of loops) {
      const next = wanted.get(linkId);
      if (!next || `${next.relayUrl}/${next.mailbox}` !== running.signature) {
        running.controller.abort();
        loops.delete(linkId);
      }
    }
    for (const [linkId, mailbox] of wanted) {
      if (loops.has(linkId)) continue;
      const controller = new AbortController();
      loops.set(linkId, { controller, signature: `${mailbox.relayUrl}/${mailbox.mailbox}` });
      void loop(mailbox, controller);
    }
  }

  return {
    /** Starts loops for new relayed links and stops those that are gone. */
    reconcile() {
      if (stopped) return Promise.resolve();
      const run = (reconciling ?? Promise.resolve()).then(syncLoops).catch((error) =>
        logger.warn({ err: error }, "federation relay mailboxes not updated"));
      reconciling = run;
      return run;
    },
    stop() {
      stopped = true;
      for (const { controller } of loops.values()) controller.abort();
      loops.clear();
    },
    /** Links with a running mailbox loop (for tests and diagnostics). */
    running() {
      return [...loops.keys()];
    },
  };
}

export type FederationRelayMailbox = ReturnType<typeof createFederationRelayMailbox>;
