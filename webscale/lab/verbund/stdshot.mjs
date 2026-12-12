#!/usr/bin/env node
// Counts which avatars lab A shows: old character (cap-v1 PNG or WebGL canvas) or built avatars.
// Also takes screenshots (light and dark, desktop and narrow) and collects console errors.
//   labrun webscale/lab/verbund/stdshot.mjs [prefix]
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const prefix = process.argv[2] ?? "std";
const out = "/home/lab/shots";
fs.mkdirSync(out, { recursive: true });
const lab = JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8"));
const firstAgent = Object.values(lab.agents)[0];
const base = "http://127.0.0.1:3199/LAB";
const pages = { agents: "/agents", org: "/org", agent: `/agents/${firstAgent.urlKey ?? firstAgent.id}`, dashboard: "/dashboard" };
const browser = await chromium.launch();
const errors = [], counts = {};
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "narrow"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${theme}/${tag} ${page.url().slice(22, 70)}: ${m.text().slice(0, 160)}`); });
    page.on("pageerror", (e) => errors.push(`${theme}/${tag} pageerror: ${String(e).slice(0, 160)}`));
    await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
    for (const [name, path] of Object.entries(pages)) {
      await page.goto(base + path, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(2000);
      const c = await page.evaluate(() => {
        const srcs = [...document.querySelectorAll("img")].map((i) => i.currentSrc || i.src);
        const css = [...document.querySelectorAll("[style*='agent-avatars']")].map((e) => e.getAttribute("style"));
        const all = [...srcs, ...css];
        return { oldPng: all.filter((s) => s.includes("/agent-avatars/cap-v1/")).length, built: all.filter((s) => s.includes("/agent-avatars/built/")).length,
          canvases: document.querySelectorAll("[data-slot='agent-avatar'] ~ span canvas, span canvas").length };
      });
      if (theme === "light" && tag === "desk") counts[name] = c;
      await page.screenshot({ path: `${out}/${prefix}-${name}-${theme}-${tag}.png` });
    }
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ shots: fs.readdirSync(out).filter((f) => f.startsWith(`${prefix}-`)).length, counts, errors: errors.filter((e) => !e.includes("404")), errors404: errors.filter((e) => e.includes("404")).length }));
