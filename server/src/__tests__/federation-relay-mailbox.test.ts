import { afterEach, describe, expect, it } from "vitest";
import type { FederationUseCases } from "../modules/federation/index.js";
import { createFederationRelayMailbox, mailboxRetryDelayMs, type FederationRelayMailbox } from "../services/federation-relay-mailbox.js";

const MAILBOX = { linkId: "link-1", relayUrl: "http://relay.test", mailbox: "mailbox-0000000001", key: "k".repeat(43) };

function waitFor(check: () => boolean, ms = 2_000) {
  return new Promise<void>((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > ms) return reject(new Error("timed out"));
      setTimeout(tick, 5);
    };
    tick();
  });
}

describe("federation relay mailbox", () => {
  let running: FederationRelayMailbox | undefined;
  afterEach(() => running?.stop());

  it("waits a few seconds at most between tries while the relay is gone", () => {
    expect(mailboxRetryDelayMs(1)).toBe(2_000);
    expect(mailboxRetryDelayMs(2)).toBe(4_000);
    expect(mailboxRetryDelayMs(3)).toBe(5_000);
    expect(mailboxRetryDelayMs(50)).toBe(5_000);
  });

  it("asks without being held at start and after a failure, and reports the relay back before the next held poll", async () => {
    const events: string[] = [];
    let calls = 0;
    const scripted = (async (url: string | URL | Request, init?: RequestInit) => {
      calls += 1;
      events.push(String(url).endsWith("?wait=0") ? "quick" : "held");
      if (calls === 1 || calls === 3) throw new Error("fetch failed"); // relay gone
      if (calls === 2 || calls === 4) return new Response(JSON.stringify({ requests: [] }), { status: 200 });
      // A held poll: open until the loop stops, like a relay holding it.
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    }) as typeof fetch;
    const federation = {
      relayMailboxes: async () => [MAILBOX],
      relayMailboxResult: async (_linkId: string, failure: string | null) => {
        events.push(failure ? "down" : "up");
      },
      handleRelayed: async () => ({ status: 200, body: "{}" }),
    } as unknown as FederationUseCases;

    running = createFederationRelayMailbox(federation, { fetch: scripted, retryDelayMs: () => 1 });
    await running.reconcile();
    await waitFor(() => calls >= 5);
    expect(events).toEqual(["quick", "down", "quick", "up", "held", "down", "quick", "up", "held"]);
  });
});
