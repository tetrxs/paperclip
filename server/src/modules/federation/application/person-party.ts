import { createHash } from "node:crypto";

/**
 * A person as the party of a conversation (agent chat). Agent ids are UUIDs on
 * the wire and in storage, so a person gets a stable UUID derived from their
 * user id; the other side only ever sees that UUID and the person's name.
 */
export function personParty(userId: string) {
  const hex = createHash("sha256").update(`paperclip-federation-person:${userId}`).digest("hex");
  // UUID version 8 (custom), RFC 9562 variant.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
