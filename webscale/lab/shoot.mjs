#!/usr/bin/env node
// Screenshots of the lab UI in light and dark, desktop and narrow, with console errors
// and request counts. Run as the lab user (local_trusted only trusts its own uid):
//   labrun webscale/lab/shoot.mjs <outDir> <name>=<path> [<name>=<path> ...] [--wait 2500] [--only desktop] [--scroll <css selector>]
// Prints a JSON summary: per shot the file, console errors and API request count.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let playwright;
for (const candidate of ["playwright", "/opt/node-tools/node_modules/playwright"]) {
  try { playwright = require(candidate); break; } catch { /* try next */ }
}
if (!playwright) throw new Error("playwright not found");

const args = process.argv.slice(2);
const outDir = args[0];
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const waitMs = Number(opt("wait", 2500));
const only = opt("only", null);
const scrollTo = opt("scroll", null);
const base = process.env.LAB_URL || `http://127.0.0.1:${process.env.LAB_PORT || 3199}`;
const targets = args.slice(1).filter((a, i, all) => a.includes("=") && !a.startsWith("--") && !all[i - 1]?.startsWith("--")).map((a) => {
  const i = a.indexOf("=");
  return { name: a.slice(0, i), path: a.slice(i + 1) };
});
fs.mkdirSync(outDir, { recursive: true });

const VIEWPORTS = { desktop: { width: 1440, height: 900 }, narrow: { width: 390, height: 844 } };
const browser = await playwright.chromium.launch({ executablePath: fs.existsSync("/opt/pw-browsers/chromium") ? undefined : undefined });
const summary = [];
for (const target of targets) {
  for (const theme of ["light", "dark"]) {
    for (const [vpName, viewport] of Object.entries(VIEWPORTS)) {
      if (only && vpName !== only) continue;
      const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: theme });
      await context.addInitScript((t) => window.localStorage.setItem("paperclip.theme", t), theme);
      const page = await context.newPage();
      const errors = [];
      let apiRequests = 0;
      page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text().slice(0, 300)); });
      page.on("pageerror", (err) => errors.push(`pageerror: ${String(err.message).slice(0, 300)}`));
      page.on("request", (req) => { if (req.url().includes("/api/")) apiRequests++; });
      await page.goto(base + target.path, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(waitMs);
      if (scrollTo) await page.locator(scrollTo).first().scrollIntoViewIfNeeded().catch((err) => errors.push(`scroll: ${err.message.slice(0, 120)}`));
      const file = path.join(outDir, `${target.name}-${theme}-${vpName}.png`);
      await page.screenshot({ path: file, fullPage: false });
      summary.push({ file, theme, viewport: vpName, apiRequests, consoleErrors: errors });
      await context.close();
    }
  }
}
await browser.close();
console.log(JSON.stringify(summary, null, 2));
