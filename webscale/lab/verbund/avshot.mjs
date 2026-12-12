#!/usr/bin/env node
// Screenshots of the avatar builder on lab A: open it on an agent, build, save.
//   labrun webscale/lab/verbund/avshot.mjs <agentRef> [more agent refs to dress]
// AV_SHOT sets the file prefix (default av).
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [agent] = process.argv.slice(2);
const prefix = process.env.AV_SHOT ?? "av";
const out = "/home/lab/shots";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const base = "http://127.0.0.1:3199/LAB";
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "narrow"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${theme}/${tag} ${page.url().slice(22, 70)}: ${m.text().slice(0, 160)}`); });
    page.on("pageerror", (e) => errors.push(`${theme}/${tag} pageerror: ${String(e).slice(0, 160)}`));
    await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
    await page.goto(`${base}/agents/${agent}`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(1200);
    await page.getByRole("button", { name: /Change .*avatar/ }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${prefix}-open-${theme}-${tag}.png` });
    await page.getByRole("button", { name: "People" }).click();
    await page.getByRole("tab", { name: "Clothing", exact: true }).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${prefix}-clothing-${theme}-${tag}.png` });
    await page.getByRole("button", { name: "Clothing: hoodie" }).click();
    await page.getByRole("tab", { name: "Hair and hats" }).click();
    await page.waitForTimeout(1500);
    await page.getByRole("button", { name: "Hair and hats: hat", exact: true }).click();
    await page.getByRole("button", { name: "deep tide" }).click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${out}/${prefix}-dressed-${theme}-${tag}.png` });
    await page.getByRole("button", { name: "Save avatar" }).click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${prefix}-saved-${theme}-${tag}.png` });
    await page.goto(`${base}/agents`, { waitUntil: "networkidle" }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${prefix}-list-${theme}-${tag}.png` });
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ shots: fs.readdirSync(out).filter((f) => f.startsWith(`${prefix}-`)).length, errors }));
