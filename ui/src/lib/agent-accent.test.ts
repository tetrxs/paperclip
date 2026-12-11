import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_PALETTE_IDS, legacyAgentAppearance } from "@paperclipai/shared";
import { agentAccentColor, agentAccentVar } from "./agent-accent";

const css = readFileSync(resolve(import.meta.dirname, "../index.css"), "utf8");

function accentBlock(selector: ":root" | ".dark"): Record<string, string> {
  const re = new RegExp(`${selector.replace(".", "\\.")} \\{\\n((?:\\s+--agent-accent-[a-z-]+: #[0-9a-f]{6};\\n)+)\\}`);
  const match = css.match(re);
  if (!match) return {};
  return Object.fromEntries([...match[1].matchAll(/--agent-accent-([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lum = (hex: string) => {
  const [r, g, b] = rgb(hex).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const distance = (a: string, b: string) => Math.hypot(...rgb(a).map((c, i) => c - rgb(b)[i]));

describe("agent accent colors", () => {
  for (const [mode, selector, background] of [["light", ":root", "#ffffff"], ["dark", ".dark", "#171717"]] as const) {
    const tokens = accentBlock(selector);

    it(`defines an accent for every palette in ${mode} mode`, () => {
      expect(Object.keys(tokens).sort()).toEqual([...AGENT_PALETTE_IDS].sort());
    });

    it(`keeps text contrast of at least 4.5:1 in ${mode} mode`, () => {
      for (const [id, hex] of Object.entries(tokens)) {
        expect(contrast(hex, background), `${id} ${hex}`).toBeGreaterThanOrEqual(4.5);
      }
    });

    it(`keeps accents apart from each other in ${mode} mode`, () => {
      const entries = Object.entries(tokens);
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          expect(distance(entries[i][1], entries[j][1]), `${entries[i][0]} vs ${entries[j][0]}`).toBeGreaterThan(0.12);
        }
      }
    });
  }

  it("resolves the accent from the stored palette", () => {
    expect(agentAccentVar({ appearance: { schemaVersion: 1, characterVersion: "cap-v1", paletteId: "deep-tide" } }))
      .toBe("var(--agent-accent-deep-tide)");
  });

  it("falls back to the same id-derived palette as the avatar", () => {
    const id = "6f1c2c0e-0000-4000-8000-000000000001";
    expect(agentAccentVar({ id })).toBe(`var(--agent-accent-${legacyAgentAppearance(id).paletteId})`);
    expect(agentAccentVar({ id })).toBe(agentAccentVar({ id, appearance: null }));
  });

  it("returns a neutral token without an agent", () => {
    expect(agentAccentColor(null)).toBe("var(--muted-foreground)");
  });
});
