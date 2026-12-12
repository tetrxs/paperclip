import { afterEach, describe, expect, it } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { BUILT_AVATAR_STYLES } from "@paperclipai/shared";
import { builtAvatarStyles, renderBuiltAvatar, renderBuiltAvatarPng } from "../services/agent-avatar-builder.js";
import sharp from "sharp";
import { agentAvatarRoutes } from "../routes/agent-avatars.js";

const cleanups: Array<() => Promise<unknown>> = [];
afterEach(async () => { await Promise.all(cleanups.splice(0).map((fn) => fn())); });

describe("avatar builder", () => {
  it("describes every style with its parts, choices, colours and licence", () => {
    const styles = builtAvatarStyles();
    expect(styles.map((s) => s.id)).toEqual([...BUILT_AVATAR_STYLES]);
    const avataaars = styles.find((s) => s.id === "avataaars")!;
    expect(avataaars.license).toMatch(/commercial/i);
    const clothing = avataaars.parts.find((p) => p.key === "clothing")!;
    expect(clothing.kind).toBe("choice");
    expect(clothing.values).toContain("hoodie");
    expect(clothing.values).not.toContain("none");
    // Optional parts can be left off.
    expect(avataaars.parts.find((p) => p.key === "accessories")!.values[0]).toBe("none");
    expect(avataaars.parts.find((p) => p.key === "clothesColor")!.kind).toBe("color");
    // Nothing to choose: not offered.
    expect(avataaars.parts.some((p) => p.key === "nose" || p.key === "backgroundColor")).toBe(false);
  });

  it("renders the same SVG for the same choices and dresses the avatar as chosen", () => {
    const hoodie = renderBuiltAvatar({ style: "avataaars", seed: "Lena", options: { clothing: "hoodie", clothesColor: "65c9ff" } });
    expect(hoodie.startsWith("<svg")).toBe(true);
    expect(renderBuiltAvatar({ style: "avataaars", seed: "Lena", options: { clothesColor: "65c9ff", clothing: "hoodie" } })).toBe(hoodie);
    const blazer = renderBuiltAvatar({ style: "avataaars", seed: "Lena", options: { clothing: "blazerAndShirt", clothesColor: "65c9ff" } });
    expect(blazer).not.toBe(hoodie);
  });

  it("ignores parts and values the style does not have", () => {
    const plain = renderBuiltAvatar({ style: "bottts", seed: "x", options: {} });
    expect(renderBuiltAvatar({ style: "bottts", seed: "x", options: { clothing: "hoodie", eyes: "notAnEye" } })).toBe(plain);
  });

  it("can take an optional part off and grey the avatar out", () => {
    const withGlasses = renderBuiltAvatar({ style: "avataaars", seed: "x", options: { accessories: "round" } });
    const without = renderBuiltAvatar({ style: "avataaars", seed: "x", options: { accessories: "none" } });
    expect(withGlasses).not.toBe(without);
    expect(renderBuiltAvatar({ style: "avataaars", seed: "x", options: {} }, { muted: true })).toContain("grayscale");
  });

  it("serves built avatars and the style list without sign-in, locked down as images", async () => {
    const app = express(); app.use("/api", agentAvatarRoutes().router);
    const server = await new Promise<Server>((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
    cleanups.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/api`;
    const ok = await fetch(`${base}/agent-avatars/built/avataaars.svg?seed=Lena&clothing=hoodie`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("image/svg+xml");
    expect(ok.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(await ok.text()).toContain("<svg");
    expect((await fetch(`${base}/agent-avatars/built/gravatar.svg?seed=x`)).status).toBe(400);
    expect((await fetch(`${base}/agent-avatars/built/avataaars.svg?seed=x&top=%3Cscript%3E`)).status).toBe(400);
    const styles = await (await fetch(`${base}/agent-avatar-styles`)).json() as { styles: Array<{ id: string }> };
    expect(styles.styles).toHaveLength(BUILT_AVATAR_STYLES.length);
  });
  it("draws a built avatar as a PNG for places that need pixels, such as a Slack app icon", async () => {
    const png = await renderBuiltAvatarPng({ style: "avataaars", seed: "Lena", options: {} }, { size: 512, background: "#171717" });
    const meta = await sharp(png).metadata();
    expect(meta.format).toBe("png");
    expect([meta.width, meta.height]).toEqual([512, 512]);
    expect(meta.hasAlpha).toBe(false);
  });
});
