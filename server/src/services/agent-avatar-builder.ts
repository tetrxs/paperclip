import sharp from "sharp";
import { createAvatar, type Style } from "@dicebear/core";
import { avataaars, bottts, lorelei, notionists, openPeeps } from "@dicebear/collection";
import { BUILT_AVATAR_STYLES, type BuiltAvatar, type BuiltAvatarStyle } from "@paperclipai/shared";

/**
 * The avatar builder: freely licensed DiceBear styles, rendered offline.
 * Every part a style lets you choose (clothing, hair, glasses, colours) becomes
 * a part in the builder; optional parts can be left off with "none".
 */

export type BuiltAvatarPart = { key: string; kind: "choice" | "color"; values: string[] };
export type BuiltAvatarStyleInfo = { id: BuiltAvatarStyle; label: string; creator: string; license: string; licenseUrl: string | null; parts: BuiltAvatarPart[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyStyle = Style<any>;
const STYLES: Record<BuiltAvatarStyle, { style: AnyStyle; label: string }> = {
  avataaars: { style: avataaars as AnyStyle, label: "People" },
  openPeeps: { style: openPeeps as AnyStyle, label: "Sketch" },
  notionists: { style: notionists as AnyStyle, label: "Line art" },
  bottts: { style: bottts as AnyStyle, label: "Robots" },
  lorelei: { style: lorelei as AnyStyle, label: "Portrait" },
};

/** Offered where a style names only one colour. */
const GENERIC_COLORS = ["262e33", "3c4f5c", "929598", "e6e6e6", "ffffff", "65c9ff", "5199e4", "25557c", "a7ffc4", "ffdeb5", "ffafb9", "ff5c5c", "ff488e", "ffffb1", "a55728", "2c1b18"];
/** Not offered: the backdrop is the page, and parts with a single shape. */
const SKIPPED = new Set(["backgroundColor", "backgroundType", "backgroundRotation", "base", "style", "seed", "flip", "rotate", "scale", "radius", "size", "clip", "randomizeIds", "translateX", "translateY"]);

type SchemaProperty = { type?: string; items?: { enum?: string[]; pattern?: string }; default?: unknown };

function partsOf(style: AnyStyle): BuiltAvatarPart[] {
  const properties = (style.schema?.properties ?? {}) as Record<string, SchemaProperty>;
  const parts: BuiltAvatarPart[] = [];
  for (const [key, property] of Object.entries(properties)) {
    if (SKIPPED.has(key) || property.type !== "array" || !property.items) continue;
    const optional = `${key}Probability` in properties;
    if (property.items.enum) {
      if (property.items.enum.length < 2 && !optional) continue;
      parts.push({ key, kind: "choice", values: [...(optional ? ["none"] : []), ...property.items.enum] });
    } else if (property.items.pattern) {
      const defaults = Array.isArray(property.default) ? (property.default as string[]).filter((c) => /^[0-9a-f]{6}$/i.test(c)) : [];
      parts.push({ key, kind: "color", values: defaults.length > 1 ? defaults : GENERIC_COLORS });
    }
  }
  return parts;
}

const INFO: BuiltAvatarStyleInfo[] = BUILT_AVATAR_STYLES.map((id) => {
  const { style, label } = STYLES[id];
  const meta = (style.meta ?? {}) as { creator?: string; license?: { name?: string; url?: string } };
  return { id, label, creator: meta.creator ?? "", license: meta.license?.name ?? "", licenseUrl: meta.license?.url ?? null, parts: partsOf(style) };
});

export function builtAvatarStyles(): BuiltAvatarStyleInfo[] {
  return INFO;
}

export function renderBuiltAvatar(built: BuiltAvatar, options: { muted?: boolean } = {}): string {
  const info = INFO.find((s) => s.id === built.style);
  if (!info) throw new Error(`Unknown avatar style ${built.style}`);
  const dicebear: Record<string, unknown> = { seed: built.seed };
  const properties = (STYLES[built.style].style.schema?.properties ?? {}) as Record<string, SchemaProperty>;
  for (const part of info.parts) {
    const value = built.options[part.key];
    if (value === undefined) continue;
    const known = part.kind === "color" ? /^[0-9a-f]{6}$/i.test(value) : part.values.includes(value);
    if (!known) continue;
    const probability = `${part.key}Probability`;
    if (value === "none") { dicebear[probability] = 0; continue; }
    dicebear[part.key] = [part.kind === "color" ? value.toLowerCase() : value];
    if (probability in properties) dicebear[probability] = 100;
  }
  const svg = createAvatar(STYLES[built.style].style, dicebear).toString();
  return options.muted ? svg.replace(/^<svg /, '<svg style="filter:grayscale(1);opacity:.6" ') : svg;
}

/** Pixels for places that cannot show SVG (Slack app icons). Without a background the PNG stays transparent. */
export async function renderBuiltAvatarPng(built: BuiltAvatar, options: { size: number; muted?: boolean; background?: string }): Promise<Buffer> {
  const svg = Buffer.from(renderBuiltAvatar(built, { muted: options.muted }));
  let image = sharp(svg, { density: 300 }).resize(options.size, options.size, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  if (options.background) image = image.flatten({ background: options.background });
  return image.png().toBuffer();
}
