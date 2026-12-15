import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createFederationRelay, type FederationRelay } from "../services/federation-relay.js";

const KEY = "k".repeat(43);

describe("federation relay", () => {
  let relay: FederationRelay;
  let server: Server;
  let base: string;

  async function start(options: Parameters<typeof createFederationRelay>[0] = {}) {
    relay = createFederationRelay({ waitMs: 2_000, pollHoldMs: 300, ...options });
    server = createServer((req, res) => {
      if (!relay.handle(req, res)) {
        res.statusCode = 404;
        res.end("not relay");
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  beforeEach(async () => start());
  afterEach(async () => {
    relay.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const poll = (mailbox: string, key = KEY) =>
    fetch(`${base}/relay/v1/poll/${mailbox}`, { method: "POST", headers: { "x-relay-key": key } });
  const reply = (id: string, payload: unknown, key = KEY) =>
    fetch(`${base}/relay/v1/reply/${id}`, { method: "POST", headers: { "x-relay-key": key, "content-type": "application/json" }, body: JSON.stringify(payload) });
  const send = (mailbox: string, path: string, body = "{}", headers: Record<string, string> = {}) =>
    fetch(`${base}/relay/v1/to/${mailbox}${path}`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

  it("passes a federation request to the mailbox owner and the answer back", async () => {
    expect((await poll("mailbox-one-0001")).status).toBe(200); // first poll claims the mailbox
    const sent = send("mailbox-one-0001", "/api/federation/v1/exchange", '{"messages":[]}', {
      "x-paperclip-federation-link": "link", "x-paperclip-federation-signature": "sig", cookie: "secret",
    });
    const picked = (await (await poll("mailbox-one-0001")).json()) as { requests: Array<{ id: string; path: string; headers: Record<string, string>; body: string }> };
    expect(picked.requests).toHaveLength(1);
    const request = picked.requests[0]!;
    expect(request.path).toBe("/api/federation/v1/exchange");
    expect(request.body).toBe('{"messages":[]}');
    expect(request.headers["x-paperclip-federation-link"]).toBe("link");
    expect(request.headers["x-paperclip-federation-signature"]).toBe("sig");
    expect(request.headers.cookie).toBeUndefined();
    expect((await reply(request.id, { status: 200, body: '{"accepted":[]}' })).status).toBe(204);
    const answer = await sent;
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ accepted: [] });
  });

  it("hands a request to a poll that is already waiting", async () => {
    await poll("mailbox-two-0002");
    const waiting = poll("mailbox-two-0002");
    await new Promise((resolve) => setTimeout(resolve, 50));
    const sent = send("mailbox-two-0002", "/api/federation/v1/hello");
    const picked = (await (await waiting).json()) as { requests: Array<{ id: string }> };
    expect(picked.requests).toHaveLength(1);
    await reply(picked.requests[0]!.id, { status: 200, body: '{"paperclip":"federation-v1"}' });
    expect((await sent).status).toBe(200);
  });

  it("only the first key may fetch from a mailbox or answer for it", async () => {
    await poll("mailbox-three-03");
    expect((await poll("mailbox-three-03", "x".repeat(43))).status).toBe(403);
    const sent = send("mailbox-three-03", "/api/federation/v1/hello");
    const picked = (await (await poll("mailbox-three-03")).json()) as { requests: Array<{ id: string }> };
    expect((await reply(picked.requests[0]!.id, { status: 200, body: "{}" }, "x".repeat(43))).status).toBe(403);
    await reply(picked.requests[0]!.id, { status: 200, body: "{}" });
    await sent;
  });

  it("refuses anything but the federation endpoints, and short or odd mailbox names", async () => {
    await poll("mailbox-four-004");
    expect((await send("mailbox-four-004", "/api/companies")).status).toBe(404);
    expect((await send("mailbox-four-004", "/api/federation/v1/../../companies")).status).toBe(404);
    expect((await poll("short")).status).toBe(400);
    expect((await poll("mailbox-five-005", "short")).status).toBe(400);
  });

  it("says at once when nobody is fetching from a mailbox", async () => {
    const started = Date.now();
    const answer = await send("mailbox-nobody-0", "/api/federation/v1/hello");
    expect(answer.status).toBe(503);
    expect(((await answer.json()) as { code: string }).code).toBe("mailbox_offline");
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("answers as offline when no poll picks a request up in time", async () => {
    await relay.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await start({ offlineAfterMs: 300 });
    await poll("mailbox-gone-0008"); // polled once, then the owner went away
    const answer = await send("mailbox-gone-0008", "/api/federation/v1/hello");
    expect(answer.status).toBe(503);
    expect(((await answer.json()) as { code: string }).code).toBe("mailbox_offline");
  });

  it("gives up on an unanswered request after the wait", async () => {
    await poll("mailbox-slow-006");
    const sent = send("mailbox-slow-006", "/api/federation/v1/hello");
    await poll("mailbox-slow-006"); // picked up, never answered
    const answer = await sent;
    expect(answer.status).toBe(504);
    expect(((await answer.json()) as { code: string }).code).toBe("relay_timeout");
  });

  it("returns an empty list when nothing arrives while the poll is held", async () => {
    const answer = await poll("mailbox-empty-07");
    expect(await answer.json()).toEqual({ requests: [] });
  });

  it("answers a poll with wait=0 at once instead of holding it", async () => {
    await relay.stop();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await start({ pollHoldMs: 5_000 });
    const started = Date.now();
    const answer = await fetch(`${base}/relay/v1/poll/mailbox-quick-08?wait=0`, { method: "POST", headers: { "x-relay-key": KEY } });
    expect(await answer.json()).toEqual({ requests: [] });
    expect(Date.now() - started).toBeLessThan(1_000);
    // The mailbox counts as fetched from, so a sender is queued, not refused.
    const sent = send("mailbox-quick-08", "/api/federation/v1/exchange");
    const held = (await (await poll("mailbox-quick-08")).json()) as { requests: { id: string }[] };
    expect(held.requests).toHaveLength(1);
    await reply(held.requests[0]!.id, { status: 200, body: "{}" });
    expect((await sent).status).toBe(200);
  });

  it("says it is a relay, for setup checks", async () => {
    expect(await (await fetch(`${base}/relay/v1/health`)).json()).toEqual({ relay: "paperclip-federation-relay-v1" });
  });

  it("leaves other paths to the server it is built into", async () => {
    expect(await (await fetch(`${base}/api/health`)).text()).toBe("not relay");
  });
});
