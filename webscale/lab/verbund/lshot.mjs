#!/usr/bin/env node
// Screenshots of the Partners tab with shared learnings (G3 L2) on lab A and B.
//   labrun webscale/lab/verbund/lshot.mjs   (G3_STATE, default /home/lab/g3fw.json)
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const s = JSON.parse(fs.readFileSync(process.env.G3_STATE ?? "/home/lab/g3fw.json", "utf8"));
const out = "/home/lab/shots";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const pages = [["A", `http://127.0.0.1:3199/LAB/projects/${s.projectA}/federation`], ["B", `http://127.0.0.1:3399/LAB/projects/${s.projectB}/federation`]];
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "narrow"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${theme}/${tag}: ${m.text().slice(0, 160)}`); });
    page.on("pageerror", (e) => errors.push(`${theme}/${tag} pageerror: ${String(e).slice(0, 160)}`));
    await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
    for (const [name, url] of pages) {
      await page.goto(url, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(1500);
      const box = page.locator("[data-federation-learnings]").first();
      await box.scrollIntoViewIfNeeded().catch(() => {});
      await box.screenshot({ path: `${out}/ln-${name}-${theme}-${tag}.png` }).catch((e) => errors.push(`${name}: no learnings box ${String(e).slice(0, 80)}`));
    }
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ shots: fs.readdirSync(out).filter((f) => f.startsWith("ln-")).length, errors }));
