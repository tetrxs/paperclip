import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
import {
  FEDERATION_HEADER_LINK,
  FEDERATION_HEADER_SIGNATURE,
  FEDERATION_HEADER_TIME,
  FEDERATION_MAX_CLOCK_SKEW_MS,
} from "../domain/federation.js";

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
export function signRequest(input: { privateKey: string; linkId: string; body: string; now: Date }) {
  const time = String(input.now.getTime());
  const key = createPrivateKey({ key: Buffer.from(input.privateKey, "base64"), format: "der", type: "pkcs8" });
  const signature = sign(null, signedPayload(input.linkId, time, input.body), key).toString("base64");
  return {
    [FEDERATION_HEADER_LINK]: input.linkId,
    [FEDERATION_HEADER_TIME]: time,
    [FEDERATION_HEADER_SIGNATURE]: signature,
  };
}

export type VerifyResult = { ok: true; linkId: string } | { ok: false; reason: "missing" | "stale" | "signature" };

/** Cheap check before reading a body: a link id and a timestamp within the allowed skew. */
export function looksFresh(headers: Record<string, unknown>, now: Date) {
  const time = Number(headers[FEDERATION_HEADER_TIME]);
  return readLinkHeader(headers) !== null && Number.isFinite(time) && Math.abs(now.getTime() - time) <= FEDERATION_MAX_CLOCK_SKEW_MS;
}

export function readLinkHeader(headers: Record<string, unknown>) {
  const value = headers[FEDERATION_HEADER_LINK];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function verifyRequest(input: { publicKey: string; headers: Record<string, unknown>; body: string; now: Date }): VerifyResult {
  const linkId = readLinkHeader(input.headers);
  const time = input.headers[FEDERATION_HEADER_TIME];
  const signature = input.headers[FEDERATION_HEADER_SIGNATURE];
  if (!linkId || typeof time !== "string" || typeof signature !== "string") return { ok: false, reason: "missing" };
  const sentAt = Number(time);
  const now = input.now.getTime();
  if (!Number.isFinite(sentAt) || Math.abs(now - sentAt) > FEDERATION_MAX_CLOCK_SKEW_MS) return { ok: false, reason: "stale" };
  try {
    const key = createPublicKey({ key: Buffer.from(input.publicKey, "base64"), format: "der", type: "spki" });
    const valid = verify(null, signedPayload(linkId, time, input.body), key, Buffer.from(signature, "base64"));
    return valid ? { ok: true, linkId } : { ok: false, reason: "signature" };
  } catch {
    return { ok: false, reason: "signature" };
  }
}

export function newInviteSecret() {
  return randomBytes(24).toString("base64url");
}

export function hashInviteSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}


/**
 * The key a link fetches its relay mailbox with. Derived from the link's own
 * private key, so it survives restarts without being stored anywhere.
 */
export function relayMailboxKey(privateKey: string) {
  return createHash("sha256").update(`paperclip-federation-relay-key\n${privateKey}`).digest("base64url");
}

/** The mailbox a link offers as a second way in, also derived from its private key. */
export function relayMailboxId(privateKey: string) {
  return createHash("sha256").update(`paperclip-federation-relay-mailbox\n${privateKey}`).digest("base64url").slice(0, 24);
}
