import { describe, expect, it } from "vitest";
import { AGENT_PALETTE_IDS, agentAppearanceSchema, appearanceForPalette, defaultBuiltAvatar, legacyAgentAppearance, randomAgentAppearance, resolveAgentAppearance, agentAvatarUrl, withPaletteColor } from "./agent-appearance.js";
import { renderAgentSvg } from "./cliplab/static.js";

describe("default avatar", () => {
  it("gives every agent without its own picture the same built style, varied by its id", () => {
    const one = resolveAgentAppearance(appearanceForPalette("deep-tide"), "agent-1");
    const two = resolveAgentAppearance(null, "agent-2");
    expect(one.built).toEqual(defaultBuiltAvatar("agent-1"));
    expect(two.built).toEqual(defaultBuiltAvatar("agent-2"));
    expect(one.built!.style).toBe(two.built!.style);
    expect(one.built!.seed).not.toBe(two.built!.seed);
    expect(one.paletteId).toBe("deep-tide");
    expect(agentAvatarUrl(one)).toMatch(/^\/api\/agent-avatars\/built\/avataaars\.svg\?/);
  });
  it("keeps an uploaded picture and a built avatar the agent already has", () => {
    const uploaded = { ...appearanceForPalette("deep-tide"), customAvatarAssetId: "22222222-2222-4222-8222-222222222222" };
    expect(resolveAgentAppearance(uploaded, "agent-1")).toEqual(uploaded);
    const built = { ...appearanceForPalette("deep-tide"), built: { style: "bottts" as const, seed: "x", options: {} } };
    expect(resolveAgentAppearance(built, "agent-1")).toEqual(built);
  });
  it("new agents start with their own built avatar, persisted with the palette", () => {
    const a = randomAgentAppearance(), b = randomAgentAppearance();
    expect(agentAppearanceSchema.safeParse(a).success).toBe(true);
    expect(a.built?.style).toBe(defaultBuiltAvatar("x").style);
    expect(a.built?.seed).not.toBe(b.built?.seed);
  });
});

describe("agent colour in the avatar (A1)", () => {
  it("dresses a built avatar in the agent's palette colour unless a colour was chosen", () => {
    const appearance = resolveAgentAppearance(appearanceForPalette("deep-tide"), "agent-1");
    const dressed = withPaletteColor(appearance.built!, "deep-tide");
    expect(dressed.options.clothesColor).toMatch(/^[0-9a-f]{6}$/);
    expect(agentAvatarUrl(appearance)).toContain(`clothesColor=${dressed.options.clothesColor}`);
    expect(withPaletteColor(appearance.built!, "cherry-pop").options.clothesColor).not.toBe(dressed.options.clothesColor);
    const chosen = { ...appearance.built!, options: { ...appearance.built!.options, clothesColor: "ff0000" } };
    expect(withPaletteColor(chosen, "deep-tide")).toEqual(chosen);
  });
  it("uses each style's own clothing part and leaves styles without one alone", () => {
    expect(withPaletteColor({ style: "openPeeps", seed: "s", options: {} }, "deep-tide").options).toHaveProperty("clothingColor");
    expect(withPaletteColor({ style: "bottts", seed: "s", options: {} }, "deep-tide").options).toHaveProperty("baseColor");
    expect(withPaletteColor({ style: "notionists", seed: "s", options: {} }, "deep-tide").options).toEqual({});
  });
});

describe("agent appearance", () => {
  it("assigns only the 17 permanent cap palettes", () => {
    for (let i = 0; i < 100; i++) expect(AGENT_PALETTE_IDS).toContain(randomAgentAppearance().paletteId);
    expect(agentAppearanceSchema.safeParse({ schemaVersion: 1, characterVersion: "cap-v1", paletteId: "muted-dream" }).success).toBe(false);
  });
  it("preserves a saved appearance and resolves legacy IDs deterministically", () => {
    const appearance = appearanceForPalette("deep-tide");
    expect(resolveAgentAppearance(appearance, "different-id").paletteId).toBe("deep-tide");
    expect(resolveAgentAppearance(null, "agent-1").paletteId).toBe(legacyAgentAppearance("agent-1").paletteId);
    expect(legacyAgentAppearance("agent-1")).toEqual(legacyAgentAppearance("agent-1"));
    expect(agentAvatarUrl(appearance, 24, 2)).toBe("/api/agent-avatars/cap-v1/deep-tide/rest.png?size=24&scale=2");
  });
  it("uses a private asset URL for custom avatars while retaining the fallback palette", () => {
    const appearance = { ...appearanceForPalette("deep-tide"), customAvatarAssetId: "22222222-2222-4222-8222-222222222222" };
    expect(resolveAgentAppearance(appearance)).toEqual(appearance);
    expect(agentAvatarUrl(appearance, 128, 2, "rest", false, "transparent", "portrait")).toBe("/api/assets/22222222-2222-4222-8222-222222222222/content");
    expect(agentAppearanceSchema.safeParse({ ...appearance, customAvatarAssetId: "https://example.test/image" }).success).toBe(false);
  });
  it("renders without a browser and preserves logical-size detail at high density", () => {
    const appearance = appearanceForPalette("bubblegum-sky");
    // ClipLab v0.2.0 draws an enlarged compact face from 16px; only 12px and
    // below (not a logical size) is body-only.
    const small = renderAgentSvg(appearance, 16, 2);
    expect(small).toContain('width="32"');
    expect(small).toContain('id="agent-face-visible"');
    const eyes = renderAgentSvg(appearance, 24, 2);
    expect(eyes).toContain('width="48"');
    expect(eyes).toContain('id="agent-face-visible"');
    expect(eyes).not.toContain('id="agent-candle-light"');
    expect(renderAgentSvg(appearance, 48, 1)).toContain('id="agent-candle-light"');
    expect(renderAgentSvg(appearance, 24, 2)).toBe(eyes);
  });
  it("renders a deterministic portrait angle with its own URL and keeps front as the default", () => {
    const appearance = appearanceForPalette("coral-mint");
    expect(agentAvatarUrl(appearance, 256, 2, "rest", false, "transparent", "portrait")).toBe("/api/agent-avatars/cap-v1/coral-mint/rest.png?size=256&scale=2&view=portrait");
    const portrait = renderAgentSvg(appearance, 256, 2, "rest", false, "portrait");
    expect(portrait).toContain('width="512"');
    expect(portrait).toBe(renderAgentSvg(appearance, 256, 2, "rest", false, "portrait"));
    expect(portrait).not.toBe(renderAgentSvg(appearance, 256, 2));
    expect(renderAgentSvg(appearance, 256, 2)).toBe(renderAgentSvg(appearance, 256, 2, "rest", false, "front"));
  });
  it("uses a separate URL for opaque Slack exports without changing ordinary portraits", () => {
    const appearance = appearanceForPalette("cherry-pop");
    expect(agentAvatarUrl(appearance, 512, 1, "rest", false, "paperclip-dark")).toBe("/api/agent-avatars/cap-v1/cherry-pop/rest.png?size=512&scale=1&background=paperclip-dark");
    expect(agentAvatarUrl(appearance)).not.toContain("background=");
  });
});

describe("built avatars", () => {
  const built = { ...appearanceForPalette("deep-tide"), built: { style: "avataaars" as const, seed: "Lena", options: { top: "hat", clothing: "hoodie", clothesColor: "65c9ff" } } };
  it("accepts a built avatar and keeps the palette for the accent", () => {
    expect(agentAppearanceSchema.safeParse(built).success).toBe(true);
    expect(resolveAgentAppearance(built).paletteId).toBe("deep-tide");
  });
  it("rejects unknown styles and unsafe option keys or values", () => {
    expect(agentAppearanceSchema.safeParse({ ...built, built: { ...built.built, style: "gravatar" } }).success).toBe(false);
    expect(agentAppearanceSchema.safeParse({ ...built, built: { ...built.built, options: { "a b": "x" } } }).success).toBe(false);
    expect(agentAppearanceSchema.safeParse({ ...built, built: { ...built.built, options: { top: "<svg>" } } }).success).toBe(false);
  });
  it("points to a stable SVG URL whatever the option order", () => {
    const url = agentAvatarUrl(built, 48, 2);
    expect(url).toBe("/api/agent-avatars/built/avataaars.svg?seed=Lena&clothesColor=65c9ff&clothing=hoodie&top=hat");
    const reordered = { ...built, built: { ...built.built, options: { clothesColor: "65c9ff", top: "hat", clothing: "hoodie" } } };
    expect(agentAvatarUrl(reordered, 24)).toBe(url);
    expect(agentAvatarUrl(built, 24, 1, "rest", true)).toBe(`${url}&muted=1`);
  });
  it("an uploaded image still wins over a built avatar", () => {
    expect(agentAvatarUrl({ ...built, customAvatarAssetId: "22222222-2222-4222-8222-222222222222" })).toBe("/api/assets/22222222-2222-4222-8222-222222222222/content");
  });
});
