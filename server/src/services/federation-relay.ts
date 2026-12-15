import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

/**
 * A relay for two Paperclips that cannot reach each other: both reach the relay
 * from the inside (outgoing HTTPS only). A side that cannot be reached keeps a
 * fetch open on its mailbox and gets the other side's federation requests
 * through it; the answer goes back the same way. The relay only passes the
 * federation endpoints through and keeps nothing on disk. It cannot forge or
 * change a message: every exchange is signed per link, and the pairing proof
 * is the one-time invite secret. It can read what it passes, like any proxy,
 * so run your own or use one you trust.
 *
 *   POST /relay/v1/to/<mailbox>/api/federation/v1/<pair|hello|pull|exchange>
 *        waits until the mailbox owner has answered (503 if nobody fetches)
 *   POST /relay/v1/poll/<mailbox>     header x-relay-key; held while empty
 *   POST /relay/v1/reply/<request>    header x-relay-key; { status, body }
 *   GET  /relay/v1/health             { relay: "paperclip-federation-relay-v1" }
 *
 * The first poll claims a mailbox for its key (kept as a hash, in memory).
 */

export const RELAY_PREFIX = "/relay/v1/";
export const RELAY_KEY_HEADER = "x-relay-key";
const MAILBOX_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const FORWARDED_PATH = /^\/api\/federation\/v1\/(pair|hello|pull|exchange)$/;
const MIN_KEY_LENGTH = 32;
const MAX_REQUESTS_PER_POLL = 20;

export interface FederationRelayOptions {
  /** How long a sender waits for the answer. Above the 25 s a fetch is held. */
  waitMs?: number;
  /** How long a poll is held while nothing is queued. */
  pollHoldMs?: number;
  /**
   * A mailbox nobody has fetched from for this long counts as offline, and a
   * request no poll has picked up within this time is answered as offline.
   */
  offlineAfterMs?: number;
  /** Mailboxes nobody has fetched from for this long are forgotten. */
  forgetAfterMs?: number;
  maxBodyBytes?: number;
  maxMailboxes?: number;
  maxQueuedPerMailbox?: number;
}

interface RelayedRequest {
  id: string;
  mailbox: string;
  path: string;
  headers: Record<string, string>;
  body: string;
  handedOut: boolean;
  finish: (answer: { status: number; body: string }) => void;
}

interface Mailbox {
  keyHash: Buffer;
  queue: RelayedRequest[];
  waiting: Set<() => void>;
  lastPollAt: number;
}

function hashKey(key: string) {
  return createHash("sha256").update(key).digest();
}

function json(res: ServerResponse, status: number, body: unknown) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function refuse(res: ServerResponse, status: number, code: string, error: string) {
  json(res, status, { error, code });
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer | null> {
  const raw = (req as { rawBody?: unknown }).rawBody;
  if (Buffer.isBuffer(raw)) return raw.length > limit ? null : raw;
  if (req.readableEnded) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buffer.length;
    if (size > limit) return null;
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function forwardedHeaders(req: IncomingMessage) {
  const headers: Record<string, string> = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (typeof value !== "string") continue;
    if (name === "content-type" || name.startsWith("x-paperclip-federation-")) headers[name] = value;
  }
  return headers;
}

export function createFederationRelay(options: FederationRelayOptions = {}) {
  const waitMs = options.waitMs ?? 55_000;
  const pollHoldMs = options.pollHoldMs ?? 25_000;
  const offlineAfterMs = options.offlineAfterMs ?? 10_000;
  const forgetAfterMs = options.forgetAfterMs ?? 24 * 60 * 60_000;
  const maxBodyBytes = options.maxBodyBytes ?? 64 * 1024 * 1024;
  const maxMailboxes = options.maxMailboxes ?? 10_000;
  const maxQueued = options.maxQueuedPerMailbox ?? 100;

  const mailboxes = new Map<string, Mailbox>();
  const pending = new Map<string, RelayedRequest>();
  const timers = new Set<NodeJS.Timeout>();
  let stopped = false;

  function later(ms: number, fn: () => void) {
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
    }, ms);
    timers.add(timer);
    return timer;
  }

  function cancel(timer: NodeJS.Timeout) {
    clearTimeout(timer);
    timers.delete(timer);
  }

  function forgetIdle(now: number) {
    for (const [id, mailbox] of mailboxes) {
      if (mailbox.waiting.size === 0 && mailbox.queue.length === 0 && now - mailbox.lastPollAt > forgetAfterMs) mailboxes.delete(id);
    }
  }

  function keyMatches(mailbox: Mailbox, key: string) {
    return timingSafeEqual(mailbox.keyHash, hashKey(key));
  }

  function isOnline(mailbox: Mailbox | undefined, now: number) {
    return Boolean(mailbox && (mailbox.waiting.size > 0 || now - mailbox.lastPollAt <= offlineAfterMs));
  }

  async function handleSend(req: IncomingMessage, res: ServerResponse, mailboxId: string, path: string) {
    if (!FORWARDED_PATH.test(path)) return refuse(res, 404, "not_federation", "The relay passes only the federation endpoints.");
    const mailbox = mailboxes.get(mailboxId);
    if (!isOnline(mailbox, Date.now())) {
      return refuse(res, 503, "mailbox_offline", "Nobody is fetching from this mailbox right now. The other Paperclip is offline or has not connected to the relay yet.");
    }
    if (mailbox!.queue.length >= maxQueued) return refuse(res, 429, "mailbox_full", "Too many requests are waiting for this mailbox.");
    const body = await readBody(req, maxBodyBytes);
    if (body === null) return refuse(res, 413, "too_large", "The request is too large for the relay.");

    const request: RelayedRequest = {
      id: randomBytes(18).toString("base64url"),
      mailbox: mailboxId,
      path,
      headers: forwardedHeaders(req),
      body: body.toString("utf8"),
      handedOut: false,
      finish: () => {},
    };
    const offline = { status: 503, body: JSON.stringify({ code: "mailbox_offline", error: "Nobody picked the request up at the relay. The other Paperclip is offline or lost its connection to the relay." }) };
    const answered = new Promise<{ status: number; body: string } | null>((resolve) => {
      const timer = later(waitMs, () => resolve(null));
      const pickup = later(offlineAfterMs, () => {
        if (!request.handedOut) done(offline);
      });
      const done = (answer: { status: number; body: string } | null) => {
        cancel(timer);
        cancel(pickup);
        resolve(answer);
      };
      request.finish = done;
      res.on("close", () => done(null));
    });
    pending.set(request.id, request);
    mailbox!.queue.push(request);
    for (const wake of [...mailbox!.waiting]) wake();

    const answer = await answered;
    pending.delete(request.id);
    const index = mailbox!.queue.indexOf(request);
    if (index >= 0) mailbox!.queue.splice(index, 1);
    if (res.writableEnded || res.destroyed) return;
    if (!answer) return refuse(res, 504, "relay_timeout", "The other Paperclip did not answer through the relay in time.");
    json(res, answer.status, answer.body);
  }

  /** `quick`: answer at once, even with nothing waiting (a poller checking the relay is back). */
  async function handlePoll(req: IncomingMessage, res: ServerResponse, mailboxId: string, quick = false) {
    const key = req.headers[RELAY_KEY_HEADER];
    if (typeof key !== "string" || key.length < MIN_KEY_LENGTH) return refuse(res, 400, "key_missing", `Send a mailbox key of at least ${MIN_KEY_LENGTH} characters.`);
    await readBody(req, 1024);
    const now = Date.now();
    let mailbox = mailboxes.get(mailboxId);
    if (!mailbox) {
      forgetIdle(now);
      if (mailboxes.size >= maxMailboxes) return refuse(res, 503, "relay_full", "The relay serves too many mailboxes.");
      mailbox = { keyHash: hashKey(key), queue: [], waiting: new Set(), lastPollAt: now };
      mailboxes.set(mailboxId, mailbox);
    } else if (!keyMatches(mailbox, key)) {
      return refuse(res, 403, "wrong_key", "This mailbox belongs to another key.");
    }
    const box = mailbox;
    box.lastPollAt = now;

    const take = () => {
      const fresh = box.queue.filter((request) => !request.handedOut).slice(0, MAX_REQUESTS_PER_POLL);
      for (const request of fresh) request.handedOut = true;
      return fresh.map(({ id, path, headers, body }) => ({ id, path, headers, body }));
    };
    let requests = take();
    if (requests.length === 0 && !stopped && !quick) {
      requests = await new Promise((resolve) => {
        const wake = () => {
          box.waiting.delete(wake);
          cancel(timer);
          res.off("close", wake);
          resolve(take());
        };
        const timer = later(pollHoldMs, wake);
        box.waiting.add(wake);
        res.on("close", wake);
      });
    }
    box.lastPollAt = Date.now();
    if (res.destroyed) {
      // The poller went away before it saw these: offer them to the next poll.
      for (const request of requests) {
        const queued = pending.get(request.id);
        if (queued) queued.handedOut = false;
      }
      return;
    }
    json(res, 200, { requests });
  }

  async function handleReply(req: IncomingMessage, res: ServerResponse, requestId: string) {
    const key = req.headers[RELAY_KEY_HEADER];
    const request = pending.get(requestId);
    const mailbox = request ? mailboxes.get(request.mailbox) : undefined;
    if (typeof key !== "string" || !request || !mailbox) return refuse(res, 404, "request_gone", "This request is no longer waiting.");
    if (!keyMatches(mailbox, key)) return refuse(res, 403, "wrong_key", "This request belongs to another mailbox.");
    const body = await readBody(req, maxBodyBytes);
    if (body === null) return refuse(res, 413, "too_large", "The answer is too large for the relay.");
    let parsed: { status?: unknown; body?: unknown };
    try {
      parsed = JSON.parse(body.toString("utf8")) as { status?: unknown; body?: unknown };
    } catch {
      return refuse(res, 400, "bad_reply", "Send the answer as JSON { status, body }.");
    }
    const status = typeof parsed.status === "number" && parsed.status >= 200 && parsed.status < 600 ? parsed.status : 502;
    request.finish({ status, body: typeof parsed.body === "string" ? parsed.body : "null" });
    res.statusCode = 204;
    res.end();
  }

  return {
    /** Handles a relay request and returns true, or returns false for any other path. */
    handle(req: IncomingMessage, res: ServerResponse): boolean {
      const url = req.url ?? "";
      if (!url.startsWith(RELAY_PREFIX)) return false;
      if (req.method === "GET" && url.split("?")[0] === `${RELAY_PREFIX}health`) {
        json(res, 200, { relay: "paperclip-federation-relay-v1" });
        return true;
      }
      if (req.method !== "POST") {
        refuse(res, 405, "method", "The relay takes POST only.");
        return true;
      }
      const path = url.split("?")[0]!.slice(RELAY_PREFIX.length);
      const [kind, id, ...rest] = path.split("/");
      const run = async () => {
        if (kind === "reply" && id && rest.length === 0) return handleReply(req, res, id);
        if (!id || !MAILBOX_PATTERN.test(id)) return refuse(res, 400, "bad_mailbox", "A mailbox name has 16 to 64 letters, digits, - or _.");
        if (kind === "poll" && rest.length === 0) return handlePoll(req, res, id, new URLSearchParams(url.split("?")[1] ?? "").get("wait") === "0");
        if (kind === "to") return handleSend(req, res, id, `/${rest.join("/")}`);
        return refuse(res, 404, "not_relay", "Unknown relay endpoint.");
      };
      run().catch(() => refuse(res, 500, "relay_error", "The relay failed on this request."));
      return true;
    },
    stop() {
      stopped = true;
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      for (const mailbox of mailboxes.values()) for (const wake of [...mailbox.waiting]) wake();
      for (const request of pending.values()) request.finish({ status: 503, body: JSON.stringify({ error: "The relay is stopping.", code: "relay_stopping" }) });
    },
    /** Mailboxes and waiting requests, for diagnostics. */
    stats() {
      return { mailboxes: mailboxes.size, waiting: pending.size };
    },
  };
}

export type FederationRelay = ReturnType<typeof createFederationRelay>;
