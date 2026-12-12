import { describe, expect, it } from "vitest";
import { generateKeyPair, signRequest, verifyRequest } from "./application/signing.js";
import {
  FEDERATION_MAX_HOPS,
  decodeInvite,
  deriveShortCode,
  encodeInvite,
  isAllowedPeerUrl,
  nextHop,
  prepareOutgoingText,
  standInName,
} from "./domain/federation.js";

describe("federation keys and signatures", () => {
  it("verifies a signed request and rejects tampering, other keys and old timestamps", () => {
    const keys = generateKeyPair();
    const other = generateKeyPair();
    const now = new Date("2026-12-12T10:00:00Z");
    const body = JSON.stringify({ messages: [{ id: "m1", text: "Hallo" }] });
    const headers = signRequest({ privateKey: keys.privateKey, linkId: "link-1", body, now });

    expect(verifyRequest({ publicKey: keys.publicKey, headers, body, now })).toEqual({ ok: true, linkId: "link-1" });
    expect(verifyRequest({ publicKey: keys.publicKey, headers, body: body.replace("Hallo", "Hallo!"), now }).ok).toBe(false);
    expect(verifyRequest({ publicKey: other.publicKey, headers, body, now }).ok).toBe(false);
    const later = new Date(now.getTime() + 6 * 60_000);
    expect(verifyRequest({ publicKey: keys.publicKey, headers, body, now: later })).toEqual({ ok: false, reason: "stale" });
  });
});

describe("federation invites", () => {
  it("round-trips an invite code and rejects garbage", () => {
    const code = encodeInvite({ url: "https://paperclip.tail1234.ts.net", linkId: "8f1c", secret: "s3cret", name: "Agentur Berg", project: "Website" });
    expect(code.startsWith("pcv1.")).toBe(true);
    expect(decodeInvite(code)).toEqual({ url: "https://paperclip.tail1234.ts.net", linkId: "8f1c", secret: "s3cret", name: "Agentur Berg", project: "Website" });
    expect(decodeInvite(`  ${code}\n`)).not.toBeNull();
    expect(decodeInvite("hello")).toBeNull();
    expect(decodeInvite("pcv1.notbase64!!")).toBeNull();
  });

  it("allows https, tailnet and local addresses, refuses plain http on the open internet", () => {
    expect(isAllowedPeerUrl("https://example.com")).toBe(true);
    expect(isAllowedPeerUrl("http://paperclip.tail1234.ts.net")).toBe(true);
    expect(isAllowedPeerUrl("http://100.101.102.103:3100")).toBe(true);
    expect(isAllowedPeerUrl("http://127.0.0.1:3199")).toBe(true);
    expect(isAllowedPeerUrl("http://localhost:3100")).toBe(true);
    expect(isAllowedPeerUrl("http://example.com")).toBe(false);
    expect(isAllowedPeerUrl("ftp://example.com")).toBe(false);
    expect(isAllowedPeerUrl("not a url")).toBe(false);
  });
});

describe("federation names", () => {
  it("derives a short code from a company name", () => {
    expect(deriveShortCode("Agentur Berg")).toBe("AB");
    expect(deriveShortCode("Webscale Media GmbH")).toBe("WM");
    expect(deriveShortCode("Labor")).toBe("LAB");
    expect(deriveShortCode("  ")).toBe("EXT");
    expect(deriveShortCode("Müller & Söhne")).toBe("MS");
  });

  it("names a stand-in with the short code", () => {
    expect(standInName("AB", "Paul")).toBe("AB · Paul");
  });
});

describe("federation text", () => {
  it("keeps external links and turns local Paperclip links into plain text", () => {
    const text = [
      "Schau dir [den Fix](https://github.com/acme/app/blob/main/src/a.ts#L10) an.",
      "Siehe [@Lena](agent://053c941a-e027-4366-91a9-7acf6fd77ea6) und [LAB-12](/LAB/issues/LAB-12).",
      "Plan: [Plan](/LAB/issues/LAB-12#document-plan)",
    ].join("\n");
    const out = prepareOutgoingText(text);
    expect(out).toContain("[den Fix](https://github.com/acme/app/blob/main/src/a.ts#L10)");
    expect(out).toContain("@Lena");
    expect(out).not.toContain("agent://");
    expect(out).toContain("LAB-12");
    expect(out).not.toContain("](/LAB/issues");
  });

  it("drops links to attachments, which travel as files, and keeps no stray image marks", () => {
    const out = prepareOutgoingText("Siehe Bild:\n\n![fehler.png](/api/attachments/fb785b38-9a1e-4453-8e6e-291663012026/content)\n\nund ![Logo](/LAB/assets/logo.png) hier.");
    expect(out).toBe("Siehe Bild:\n\nund Logo hier.");
  });

  it("caps text at 20,000 characters", () => {
    expect(prepareOutgoingText("x".repeat(25_000)).length).toBe(20_000);
  });
});

describe("federation hops", () => {
  it("counts agent hops, resets on a person and pauses past the limit", () => {
    expect(nextHop({ current: 0, fromPerson: false })).toEqual({ hops: 1, pause: false });
    expect(nextHop({ current: FEDERATION_MAX_HOPS - 1, fromPerson: false })).toEqual({ hops: FEDERATION_MAX_HOPS, pause: false });
    expect(nextHop({ current: FEDERATION_MAX_HOPS, fromPerson: false })).toEqual({ hops: FEDERATION_MAX_HOPS + 1, pause: true });
    expect(nextHop({ current: 9, fromPerson: true })).toEqual({ hops: 0, pause: false });
  });
});
