import { describe, expect, it } from "vitest";
import { federationLinkBadge, federationLinkStatus } from "./federation-status";

const now = new Date("2026-12-14T12:00:00Z");
const base = {
  status: "active" as const,
  reachability: "push" as const,
  selfUrl: "https://a.example.ts.net",
  peerUrl: "https://b.example.ts.net",
  lastContactAt: "2026-12-14T11:59:30Z",
  lastError: null as string | null,
  peerStatus: null as "paused" | "removed" | null,
};

describe("federationLinkStatus", () => {
  it("says how messages travel", () => {
    expect(federationLinkStatus(base, now)).toEqual({ tone: "ok", text: "Connected directly." });
    expect(federationLinkStatus({ ...base, reachability: "peer_pulls" }, now).text).toBe("Connected: they can't be reached from here and fetch their messages from this Paperclip.");
    expect(federationLinkStatus({ ...base, reachability: "self_pulls", selfUrl: "" }, now).text).toBe("Connected: this Paperclip can't be reached and fetches its messages from them.");
  });

  it("names the relay when a side is reached through one", () => {
    const mailbox = "https://relay.example.com/relay/v1/to/abcdefghijklmnopqrstuvwx";
    expect(federationLinkStatus({ ...base, reachability: "peer_pulls", selfUrl: mailbox, peerUrl: "" }, now).text)
      .toBe("Connected through the relay at relay.example.com.");
    expect(federationLinkStatus({ ...base, reachability: "self_pulls", selfUrl: "", peerUrl: mailbox }, now).text)
      .toBe("Connected through the relay at relay.example.com.");
  });

  it("warns when contact failed and nothing came through for a while", () => {
    expect(federationLinkStatus({ ...base, lastError: "fetch: connect ECONNREFUSED", lastContactAt: "2026-12-14T11:56:00Z" }, now))
      .toEqual({ tone: "problem", text: "No contact for 4 min: connect ECONNREFUSED. Messages wait and go out as soon as contact is back." });
    // A failure right after contact is not worth an alarm yet, but it is not "connected" either.
    expect(federationLinkStatus({ ...base, lastError: "fetch: timeout", lastContactAt: "2026-12-14T11:59:00Z" }, now))
      .toEqual({ tone: "retrying", text: "Trying again: timeout. Messages wait and go out as soon as contact is back." });
    expect(federationLinkStatus({ ...base, lastError: "relay answered 503", lastContactAt: null }, now).text)
      .toBe("No contact yet: relay answered 503. Messages wait and go out as soon as contact is back.");
  });

  it("warns when the partner stopped fetching, though nothing failed on this side", () => {
    // They fetch at least every half minute; this side only notices that they stopped.
    expect(federationLinkStatus({ ...base, reachability: "peer_pulls", lastContactAt: "2026-12-14T11:57:00Z" }, now))
      .toEqual({ tone: "problem", text: "No contact for 3 min: they have not fetched their messages. Messages wait here until they do." });
    expect(federationLinkStatus({ ...base, reachability: "peer_pulls", lastContactAt: "2026-12-14T11:59:10Z" }, now).tone).toBe("ok");
    // Directly connected links stay quiet until a delivery fails: no news is not a problem there.
    expect(federationLinkStatus({ ...base, lastContactAt: "2026-12-14T10:00:00Z" }, now).tone).toBe("ok");
  });

  it("speaks of pauses and open invites", () => {
    // A pause stops the link: what is written meanwhile is not delivered, and the sentence must not promise otherwise.
    expect(federationLinkStatus({ ...base, status: "paused" }, now)).toEqual({ tone: "paused", text: "Paused by you: nothing goes back and forth until you resume." });
    expect(federationLinkStatus({ ...base, peerStatus: "paused" }, now)).toEqual({ tone: "paused", text: "Paused by them: messages to them are not delivered until they resume." });
    expect(federationLinkStatus({ ...base, status: "invited" }, now)).toEqual({ tone: "waiting", text: "Waiting for the other side to join with the code." });
  });
});

describe("federationLinkBadge", () => {
  it("never says connected while the sentence next to it says there is no contact", () => {
    expect(federationLinkBadge(base, now)).toEqual({ status: "active", label: "Connected" });
    expect(federationLinkBadge({ ...base, lastError: "fetch failed", lastContactAt: "2026-12-14T11:56:00Z" }, now))
      .toEqual({ status: "error", label: "No contact" });
    expect(federationLinkBadge({ ...base, lastError: "fetch failed" }, now)).toEqual({ status: "pending", label: "Trying again" });
    expect(federationLinkBadge({ ...base, status: "invited" }, now)).toEqual({ status: "pending", label: "Waiting for the other side" });
    expect(federationLinkBadge({ ...base, peerStatus: "paused" }, now)).toEqual({ status: "paused", label: "Paused by them" });
    expect(federationLinkBadge({ ...base, status: "paused" }, now)).toEqual({ status: "paused", label: "Paused by you" });
    expect(federationLinkBadge({ ...base, peerStatus: "removed" }, now)).toEqual({ status: "archived", label: "Removed" });
  });
});
