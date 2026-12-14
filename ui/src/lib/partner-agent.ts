/** A colleague from a partner Paperclip: its own name there and the name this side gave the partner. */
export interface PartnerAgentInfo { remoteName: string | null; partnerName: string | null; linkId: string | null }

export function partnerAgentInfo(agent: unknown): PartnerAgentInfo | null {
  if (!agent || typeof agent !== "object") return null;
  const { adapterType, adapterConfig } = agent as { adapterType?: unknown; adapterConfig?: unknown };
  if (adapterType !== "federated") return null;
  const config = adapterConfig && typeof adapterConfig === "object" ? adapterConfig as Record<string, unknown> : {};
  const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
  return { remoteName: text(config.remoteName), partnerName: text(config.partnerName), linkId: text(config.linkId) };
}

/** How the agent is called in a thread: its own name, not the "AB · Paul" mention name. */
export function partnerDisplayName(agent: { name?: string | null; adapterType?: string; adapterConfig?: unknown }): string {
  return partnerAgentInfo(agent)?.remoteName ?? agent.name ?? "Agent";
}
