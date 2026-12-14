/** Agent-to-agent hops allowed per conversation before a person has to speak. */
export const FEDERATION_MAX_HOPS = 6;
/** Messages per hour and direction a link may carry before it pauses itself. */
export const FEDERATION_MAX_MESSAGES_PER_HOUR = 60;
/** Characters of text one message may carry. */
export const FEDERATION_MAX_TEXT = 20_000;
/** Bytes per attachment and per message. */
export const FEDERATION_MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;
export const FEDERATION_MAX_MESSAGE_BYTES = 50 * 1024 * 1024;
/** Characters of one shared learning. */
export const FEDERATION_MAX_LEARNING_TEXT = 500;
/** Learnings a link keeps at once (both sides together). */
export const FEDERATION_MAX_LEARNINGS = 200;
/** Newest learnings per partner that go into an agent's task prompt. */
export const FEDERATION_LEARNINGS_IN_PROMPT = 12;
/** Age a signed request may have. */
export const FEDERATION_MAX_CLOCK_SKEW_MS = 5 * 60_000;
export const FEDERATION_INVITE_TTL_MS = 24 * 60 * 60_000;
/** How long a fetch from a side behind a firewall is held open when nothing is waiting. */
export const FEDERATION_PULL_HOLD_MS = 25_000;

/**
 * How messages reach the other side. `push`: we send them. `peer_pulls`: the
 * other side cannot be reached and fetches them from us. `self_pulls`: we
 * cannot be reached and fetch ours from the other side.
 */
export type FederationReachability = "push" | "peer_pulls" | "self_pulls";
export const REACH_PUSH: FederationReachability = "push";
export const REACH_PEER_PULLS: FederationReachability = "peer_pulls";
export const REACH_SELF_PULLS: FederationReachability = "self_pulls";

export const FEDERATION_HEADER_LINK = "x-paperclip-federation-link";
export const FEDERATION_HEADER_TIME = "x-paperclip-federation-time";
export const FEDERATION_HEADER_SIGNATURE = "x-paperclip-federation-signature";

/** `relay`: a second way in, the inviting side's mailbox at a relay, for when `url` cannot be reached. */
export type Invite = { url: string; relay?: string; linkId: string; secret: string; name: string; project: string };

const INVITE_PREFIX = "pcv1.";

/** The code one side copies to the other: address, link and a one-time secret. */
export function encodeInvite(invite: Invite) {
  const json = JSON.stringify({ u: invite.url, ...(invite.relay ? { r: invite.relay } : {}), l: invite.linkId, s: invite.secret, n: invite.name, p: invite.project });
  return INVITE_PREFIX + Buffer.from(json).toString("base64url");
}

export function decodeInvite(code: string): Invite | null {
  const trimmed = code.trim();
  if (!trimmed.startsWith(INVITE_PREFIX)) return null;
  try {
    const raw = JSON.parse(Buffer.from(trimmed.slice(INVITE_PREFIX.length), "base64url").toString("utf8"));
    if (![raw.u, raw.l, raw.s].every((v) => typeof v === "string" && v.length > 0)) return null;
    return {
      url: raw.u,
      ...(typeof raw.r === "string" && raw.r ? { relay: raw.r } : {}),
      linkId: raw.l,
      secret: raw.s,
      name: typeof raw.n === "string" ? raw.n : "",
      project: typeof raw.p === "string" ? raw.p : "",
    };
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

const RELAY_ADDRESS = /^(.+)\/relay\/v1\/to\/([A-Za-z0-9_-]{16,64})$/;

/** Where a side that cannot be reached gets its requests: its mailbox at a relay. */
export function relayAddress(relayUrl: string, mailbox: string) {
  return `${normalizePeerUrl(relayUrl)}/relay/v1/to/${mailbox}`;
}

/** The relay and mailbox of an address made by `relayAddress`, else null. */
export function parseRelayAddress(url: string | null | undefined): { relayUrl: string; mailbox: string } | null {
  const match = url ? RELAY_ADDRESS.exec(url) : null;
  return match ? { relayUrl: match[1]!, mailbox: match[2]! } : null;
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
const LOCAL_LINK = /!?\[([^\]]*)\]\((\/[^)]*)\)/g;
/** Links to this server's attachments: the files travel themselves. */
const ATTACHMENT_LINK = /!?\[[^\]]*\]\(\/api\/attachments\/[0-9a-f-]{36}\/content\)[ \t]*\n?/gi;

/** Text as it leaves: mentions become "@Name", local links become their label, capped. */
export function prepareOutgoingText(text: string) {
  return text
    .replace(MENTION, (_m, name: string) => `@${name.replace(/^@/, "")}`)
    .replace(ATTACHMENT_LINK, "")
    .replace(LOCAL_LINK, (_m, label: string) => label)
    .replace(/\n{3,}/g, "\n\n")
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

/** An agent one side shares with the other (mirrors the db column type). */
export type FederationPeerAgent = {
  id: string;
  name: string;
  title?: string | null;
  role?: string | null;
  icon?: string | null;
  /** The agent's look (palette and built avatar); never an uploaded picture, that stays private. */
  appearance?: unknown;
  /** Short description: what the agent does. */
  description?: string | null;
};

/** How a shared agent looks on the other side: an uploaded picture is a private asset and stays home. */
export function shareableAppearance(appearance: unknown): Record<string, unknown> | null {
  if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) return null;
  const { customAvatarAssetId: _private, ...rest } = appearance as Record<string, unknown>;
  return rest;
}

/** Payload of a federation message (mirrors the db column type). */
export type FederationMessageBody = {
  text?: string;
  issueTitle?: string;
  issueIdentifier?: string | null;
  attachments?: Array<{ attachmentId?: string; name: string; contentType: string; byteSize: number }>;
  agents?: FederationPeerAgent[];
  fromName?: string;
  /** The sender is a person (agent chat), not an agent. */
  fromPerson?: boolean;
  /** kind "learning": one shared learning, added or (with removed) taken back. */
  learning?: { id: string; text?: string; authorName?: string; createdAt?: string; removed?: boolean };
};
