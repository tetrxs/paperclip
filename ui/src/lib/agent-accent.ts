import { resolveAgentAppearance, type AgentAppearance } from "@paperclipai/shared";

export type AccentAgent = { id?: string | null; appearance?: AgentAppearance | null };

/**
 * The agent's accent as a CSS variable. It follows the stored avatar palette, so
 * the dot, border or name of an agent always matches its avatar. Each token keeps
 * at least 4.5:1 contrast on the page background in light and dark mode.
 */
export function agentAccentVar(agent: AccentAgent): string {
  const appearance = resolveAgentAppearance(agent.appearance, agent.id ?? undefined);
  return `var(--agent-accent-${appearance.paletteId})`;
}

/** Accent for an optional agent; neutral when nobody is attached. */
export function agentAccentColor(agent: AccentAgent | null | undefined): string {
  if (!agent || (!agent.id && !agent.appearance)) return "var(--muted-foreground)";
  return agentAccentVar(agent);
}
