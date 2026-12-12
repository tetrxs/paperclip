import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";

/** Agent-to-agent hops allowed per conversation before a person has to speak. */
export const FEDERATION_MAX_HOPS = 6;
/** Messages per hour and direction a link may carry before it pauses itself. */
export const FEDERATION_MAX_MESSAGES_PER_HOUR = 60;
/** Characters of text one message may carry. */
export const FEDERATION_MAX_TEXT = 20_000;
/** Bytes per attachment and per message. */
export const FEDERATION_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const FEDERATION_MAX_MESSAGE_BYTES = 50 * 1024 * 1024;
/** Age a signed request may have. */
export const FEDERATION_MAX_CLOCK_SKEW_MS = 5 * 60_000;
export const FEDERATION_INVITE_TTL_MS = 24 * 60 * 60_000;

export const FEDERATION_HEADER_LINK = "x-paperclip-federation-link";
export const FEDERATION_HEADER_TIME = "x-paperclip-federation-time";
export const FEDERATION_HEADER_SIGNATURE = "x-paperclip-federation-signature";

export type KeyPair = { publicKey: string; privateKey: string };

/** A fresh Ed25519 key pair, both halves as base64 DER (SPKI / PKCS8). */
export function generateKeyPair(): KeyPair {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"),
    privateKey: privateKey.export({ type: "pkcs8", format: "der" }).toString("base64"),
  };
}

function signedPayload(linkId: string, time: string, body: string) {
  const digest = createHash("sha256").update(body).digest("hex");
  return Buffer.from(`paperclip-federation-v1\n${linkId}\n${time}\n${digest}`);
}

/**
 * Headers for a request to the other side. `linkId` is the receiver's link id,
 * so it can find the public key to check the signature with.
 */
export function signRequest(input: { privateKey: string; linkId: string; body: string; now?: Date }) {
  const time = String((input.now ?? new Date()).getTime());
  const key = createPrivateKey({ key: Buffer.from(input.privateKey, "base64"), format: "der", type: "pkcs8" });
  const signature = sign(null, signedPayload(input.linkId, time, input.body), key).toString("base64");
  return {
    [FEDERATION_HEADER_LINK]: input.linkId,
    [FEDERATION_HEADER_TIME]: time,
    [FEDERATION_HEADER_SIGNATURE]: signature,
  };
}

export type VerifyResult = { ok: true; linkId: string } | { ok: false; reason: "missing" | "stale" | "signature" };

export function readLinkHeader(headers: Record<string, unknown>) {
  const value = headers[FEDERATION_HEADER_LINK];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function verifyRequest(input: { publicKey: string; headers: Record<string, unknown>; body: string; now?: Date }): VerifyResult {
  const linkId = readLinkHeader(input.headers);
  const time = input.headers[FEDERATION_HEADER_TIME];
  const signature = input.headers[FEDERATION_HEADER_SIGNATURE];
  if (!linkId || typeof time !== "string" || typeof signature !== "string") return { ok: false, reason: "missing" };
  const sentAt = Number(time);
  const now = (input.now ?? new Date()).getTime();
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > FEDERATION_MAX_CLOCK_SKEW_MS) return { ok: false, reason: "stale" };
  try {
    const key = createPublicKey({ key: Buffer.from(input.publicKey, "base64"), format: "der", type: "spki" });
    const valid = verify(null, signedPayload(linkId, time, input.body), key, Buffer.from(signature, "base64"));
    return valid ? { ok: true, linkId } : { ok: false, reason: "signature" };
  } catch {
    return { ok: false, reason: "signature" };
  }
}

export type Invite = { url: string; linkId: string; secret: string; name: string; project: string };

const INVITE_PREFIX = "pcv1.";

export function newInviteSecret() {
  return randomBytes(24).toString("base64url");
}

export function hashInviteSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

/** The code one side copies to the other: address, link and a one-time secret. */
export function encodeInvite(invite: Invite) {
  const json = JSON.stringify({ u: invite.url, l: invite.linkId, s: invite.secret, n: invite.name, p: invite.project });
  return INVITE_PREFIX + Buffer.from(json).toString("base64url");
}

export function decodeInvite(code: string): Invite | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith(INVITE_PREFIX)) return null;
  try {
    const raw = JSON.parse(Buffer.from(trimmed.slice(INVITE_PREFIX.length), "base64url").toString("utf8"));
    if (![raw.u, raw.l, raw.s].every((v) => typeof v === "string" && v.length > 0)) return null;
    return { url: raw.u, linkId: raw.l, secret: raw.s, name: typeof raw.n === "string" ? raw.n : "", project: typeof raw.p === "string" ? raw.p : "" };
  } catch {
    return null;
  }
}

function isTailnetOrLocalHost(hostname: string) {
  if (hostname === "localhost" || hostname.endsWith(".ts.net") || hostname === "[::1]") return true;
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return false;
  if (parts[0] === 127) return true;
  // Tailscale's CGNAT range 100.64.0.0/10.
  return parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127;
}

/** Messages leave only over HTTPS, inside a tailnet, or to this machine. */
export function isAllowedPeerUrl(url: string) {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === "https:") return true;
  return parsed.protocol === "http:" && isTailnetOrLocalHost(parsed.hostname);
}

export function normalizePeerUrl(url: string) {
  return url.trim().replace(/\/+$/, "");
}

/** "Agentur Berg" -> "AB", "Labor" -> "LAB". */
export function deriveShortCode(name: string) {
  const words = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(GmbH|AG|UG|Inc|LLC|Ltd|KG|OHG|e\.?V)\b\.?/gi, " ")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  if (words.length === 0) return "EXT";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.slice(0, 4).map((w) => w[0]).join("").toUpperCase();
}

export function standInName(shortCode: string, name: string) {
  return `${shortCode} · ${name}`;
}

const MENTION = /\[@([^\]]*)\]\(agent:\/\/[0-9a-f-]{36}[^)]*\)/gi;
// Links into this Paperclip (issues, documents, routes starting with "/"): the other side cannot open them.
const LOCAL_LINK = /\[([^\]]*)\]\((\/[^)]*)\)/g;

/** Text as it leaves: mentions become "@Name", local links become their label, capped. */
export function prepareOutgoingText(text: string) {
  return text
    .replace(MENTION, (_m, name: string) => `@${name.replace(/^@/, "")}`)
    .replace(LOCAL_LINK, (_m, label: string) => label)
    .trim()
    .slice(0, FEDERATION_MAX_TEXT);
}

/** Hop counting per conversation: a person resets, past the limit the conversation pauses. */
export function nextHop(input: { current: number; fromPerson: boolean }) {
  if (input.fromPerson) return { hops: 0, pause: false };
  const hops = input.current + 1;
  return { hops, pause: hops > FEDERATION_MAX_HOPS };
}

/** Delay before the next delivery attempt: 10 s, doubling, at most 10 minutes. */
export function retryDelayMs(attempts: number) {
  return Math.min(10_000 * 2 ** Math.max(0, attempts - 1), 10 * 60_000);
}
