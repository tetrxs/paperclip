import type { FederationLink } from "../api/federation";

/** Contact may fail for a moment (a restart, a held fetch); only then is it worth saying. */
const QUIET_BEFORE_WARNING_MS = 2 * 60_000;
const RELAY_ADDRESS = /^(.+)\/relay\/v1\/to\/[A-Za-z0-9_-]{16,64}$/;

export type FederationLinkStatus = { tone: "ok" | "retrying" | "problem" | "paused" | "waiting"; text: string };

type LinkState = Pick<FederationLink, "status" | "reachability" | "selfUrl" | "peerUrl" | "lastContactAt" | "lastError"> &
  Partial<Pick<FederationLink, "peerStatus">>;

function relayHost(url: string | null) {
  const match = url ? RELAY_ADDRESS.exec(url) : null;
  if (!match) return null;
  try {
    return new URL(match[1]!).host;
  } catch {
    return match[1]!;
  }
}

function minutesSince(iso: string, now: Date) {
  return Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
}

/** One sentence on how a link carries messages, and what is wrong if it does not. */
export function federationLinkStatus(link: LinkState, now: Date = new Date()): FederationLinkStatus {
  if (link.status === "invited") return { tone: "waiting", text: "Waiting for the other side to join with the code." };
  if (link.status === "removed") return { tone: "paused", text: "Removed: no messages travel." };
  // A pause stops the link: what is written meanwhile is not delivered.
  if (link.status === "paused") return { tone: "paused", text: "Paused by you: nothing goes back and forth until you resume." };
  if (link.peerStatus === "paused") return { tone: "paused", text: "Paused by them: messages to them are not delivered until they resume." };

  const lastContact = link.lastContactAt ? new Date(link.lastContactAt).getTime() : null;
  if (link.lastError && (lastContact === null || now.getTime() - lastContact > QUIET_BEFORE_WARNING_MS)) {
    const reason = link.lastError.replace(/^fetch: /, "");
    const since = link.lastContactAt ? `No contact for ${minutesSince(link.lastContactAt, now)} min` : "No contact yet";
    return { tone: "problem", text: `${since}: ${reason}. Messages wait and go out as soon as contact is back.` };
  }

  // A failure right after contact is no alarm yet, but nothing is "connected" either.
  if (link.lastError) {
    return { tone: "retrying", text: `Trying again: ${link.lastError.replace(/^fetch: /, "")}. Messages wait and go out as soon as contact is back.` };
  }

  // When they fetch from us, nothing fails here if they stop: only the silence tells.
  if (link.reachability === "peer_pulls" && link.lastContactAt && now.getTime() - lastContact! > QUIET_BEFORE_WARNING_MS) {
    return { tone: "problem", text: `No contact for ${minutesSince(link.lastContactAt, now)} min: they have not fetched their messages. Messages wait here until they do.` };
  }

  const relay = relayHost(link.selfUrl) ?? relayHost(link.peerUrl);
  if (relay) return { tone: "ok", text: `Connected through the relay at ${relay}.` };
  if (link.reachability === "peer_pulls") return { tone: "ok", text: "Connected: they can't be reached from here and fetch their messages from this Paperclip." };
  if (link.reachability === "self_pulls") return { tone: "ok", text: "Connected: this Paperclip can't be reached and fetches its messages from them." };
  return { tone: "ok", text: "Connected directly." };
}

export type FederationLinkBadge = { status: "active" | "error" | "pending" | "paused" | "archived"; label: string };

/** The badge next to a link: ours first, then what the other side did, then whether messages get through. */
export function federationLinkBadge(link: LinkState, now: Date = new Date()): FederationLinkBadge {
  if (link.status === "invited") return { status: "pending", label: "Waiting for the other side" };
  if (link.status === "removed" || link.peerStatus === "removed") return { status: "archived", label: "Removed" };
  if (link.status === "paused") return { status: "paused", label: "Paused by you" };
  if (link.peerStatus === "paused") return { status: "paused", label: "Paused by them" };
  const tone = federationLinkStatus(link, now).tone;
  if (tone === "problem") return { status: "error", label: "No contact" };
  if (tone === "retrying") return { status: "pending", label: "Trying again" };
  return { status: "active", label: "Connected" };
}
