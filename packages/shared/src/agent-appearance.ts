import { z } from "zod";
import { CAP_V1_COLORS } from "./cliplab/palette-tokens.js";

export const AGENT_PALETTE_IDS = ["bubblegum-sky", "pink-lemonade", "orchid-peach", "coral-mint", "lime-lagoon", "arctic-blue", "solar-flare", "violet-ember", "deep-tide", "coral-current", "golden-hour", "tangerine-cobalt", "electric-grove", "flamingo-jade", "cherry-pop", "turquoise-cherry", "ultraviolet-tide"] as const;
export type AgentPaletteId = typeof AGENT_PALETTE_IDS[number];
export type CharacterPaletteId = AgentPaletteId | "muted-dream";
export const AGENT_AVATAR_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256, 512] as const;
export type AgentAvatarSize = typeof AGENT_AVATAR_SIZES[number];
export type AgentAvatarView = "front" | "portrait";
export type AgentAvatarBackground = "transparent" | "paperclip-dark";
/** sRGB PNG equivalent of index.css .dark --background: oklch(0.205 0 0). */
export const PAPERCLIP_DARK_AVATAR_BACKGROUND = "#171717";
export const CHARACTER_STATES = ["rest", "idle", "listening", "thinking", "working", "success", "confused", "sleepy", "loading"] as const;
export type CharacterState = typeof CHARACTER_STATES[number];
/** Freely licensed DiceBear styles an agent can be built from (rendered offline on the server). */
export const BUILT_AVATAR_STYLES = ["avataaars", "openPeeps", "notionists", "bottts", "lorelei"] as const;
export type BuiltAvatarStyle = typeof BUILT_AVATAR_STYLES[number];
export const builtAvatarSchema = z.object({
  style: z.enum(BUILT_AVATAR_STYLES),
  seed: z.string().max(64),
  /** Part name to choice: an option name, a 6-digit hex colour, or "none". */
  options: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().regex(/^[a-zA-Z0-9]{1,40}$/))
    .refine((options) => Object.keys(options).length <= 40, "Too many avatar options"),
}).strict();
export type BuiltAvatar = z.infer<typeof builtAvatarSchema>;
export const agentAppearanceSchema = z.object({
  schemaVersion: z.literal(1),
  characterVersion: z.literal("cap-v1"),
  paletteId: z.enum(AGENT_PALETTE_IDS),
  /** Company-scoped normalized image, set through the avatar upload service. */
  customAvatarAssetId: z.uuid().optional(),
  /** A 2D avatar put together in the avatar builder; the palette stays the agent's accent colour. */
  built: builtAvatarSchema.optional(),
}).strict();
export type AgentAppearance = z.infer<typeof agentAppearanceSchema>;

export function appearanceForPalette(paletteId: AgentPaletteId): AgentAppearance {
  return { schemaVersion: 1, characterVersion: "cap-v1", paletteId };
}
/**
 * The look every agent has until someone builds or uploads one: one style for
 * all, so a team looks of a piece, with hair, clothes and colours drawn from
 * the seed and a friendly face fixed.
 */
export const DEFAULT_BUILT_AVATAR_STYLE: BuiltAvatarStyle = "avataaars";
export function defaultBuiltAvatar(seed: string): BuiltAvatar {
  return { style: DEFAULT_BUILT_AVATAR_STYLE, seed: seed.slice(0, 64), options: { eyes: "default", mouth: "smile", eyebrows: "defaultNatural" } };
}
function withDefaultBuilt(appearance: AgentAppearance, seed: string): AgentAppearance {
  return appearance.customAvatarAssetId || appearance.built ? appearance : { ...appearance, built: defaultBuiltAvatar(seed) };
}
/** A persisted choice, never randomize while rendering. */
export function randomAgentAppearance(): AgentAppearance {
  const bytes = new Uint32Array(1);
  // Rejection sampling avoids modulo bias.
  const limit = Math.floor(0x100000000 / AGENT_PALETTE_IDS.length) * AGENT_PALETTE_IDS.length;
  do { globalThis.crypto.getRandomValues(bytes); } while (bytes[0] >= limit);
  return withDefaultBuilt(appearanceForPalette(AGENT_PALETTE_IDS[bytes[0] % AGENT_PALETTE_IDS.length]), globalThis.crypto.randomUUID());
}
/** Must match the migration: rolling base-31 hash, modulo 17 at every step. */
export function legacyAgentAppearance(id: string): AgentAppearance {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % AGENT_PALETTE_IDS.length;
  return appearanceForPalette(AGENT_PALETTE_IDS[hash]);
}
export function resolveAgentAppearance(appearance: unknown, id = "agent"): AgentAppearance {
  const parsed = agentAppearanceSchema.safeParse(appearance);
  return withDefaultBuilt(parsed.success ? parsed.data : legacyAgentAppearance(id), id);
}
export function agentAvatarUrl(appearance: AgentAppearance, size: AgentAvatarSize = 512, scale: 1 | 2 = 1, pose: CharacterState = "rest", muted = false, background: AgentAvatarBackground = "transparent", view: AgentAvatarView = "front"): string {
  if (appearance.customAvatarAssetId) return `/api/assets/${appearance.customAvatarAssetId}/content`;
  if (appearance.built) return builtAvatarUrl(withPaletteColor(appearance.built, appearance.paletteId), muted);
  return `/api/agent-avatars/${appearance.characterVersion}/${muted ? "muted-dream" : appearance.paletteId}/${pose}.png?size=${size}&scale=${scale}${background === "paperclip-dark" ? "&background=paperclip-dark" : ""}${view === "portrait" ? "&view=portrait" : ""}`;
}
export function characterStateForAgent(status: string): CharacterState {
  if (status === "running") return "working";
  if (status === "error") return "confused";
  if (status === "paused" || status === "terminated" || status === "pending_approval") return "rest";
  return "idle";
}

/** Hydrate compact agent projections without an additional per-agent request. */
export function withAgentAppearance<T extends { id: string; appearance?: AgentAppearance | null }>(agent: T) {
  const appearance = resolveAgentAppearance(agent.appearance, agent.id);
  return { ...agent, appearance, avatarUrl: agentAvatarUrl(appearance) };
}

/** Vector artwork: one URL for every size, options sorted so equal avatars share a cache entry. */
/** The part of each style that carries the agent's colour: clothes, or the robot's body. */
const PALETTE_COLOR_PART: Partial<Record<BuiltAvatarStyle, string>> = { avataaars: "clothesColor", openPeeps: "clothingColor", bottts: "baseColor" };
/**
 * A built avatar wears the agent's palette colour, so picture and accent match,
 * unless a colour for that part was chosen in the builder.
 */
export function withPaletteColor(built: BuiltAvatar, paletteId: AgentPaletteId): BuiltAvatar {
  const part = PALETTE_COLOR_PART[built.style];
  const color = CAP_V1_COLORS[paletteId]?.a;
  if (!part || !color || built.options[part] !== undefined) return built;
  return { ...built, options: { ...built.options, [part]: color.replace("#", "").toLowerCase() } };
}
export function builtAvatarUrl(built: BuiltAvatar, muted = false): string {
  const params = new URLSearchParams({ seed: built.seed });
  for (const key of Object.keys(built.options).sort()) params.set(key, built.options[key]!);
  if (muted) params.set("muted", "1");
  return `/api/agent-avatars/built/${built.style}.svg?${params.toString()}`;
}
