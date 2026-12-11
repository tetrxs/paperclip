#!/usr/bin/env node
// Checks the next step on a result card in the task chat (M5 result cards).
//   labrun /home/lab/resultcardcheck.mjs --task LAB-195 [--act merge] [--label Merge]
//          [--note "text"] [--idle 65] [--theme dark] [--width 1440] [--shot prefix]
// Data: `measure.mjs aktionen` (a pull request, a pull request whose merge fails,
// a scheduled post with its own actions).
// Measures: action buttons on the card, clicks from the card to a requested
// action, time from Confirm until the card shows the outcome, the outcome text,
// API requests while the page sits idle (the open pull request refresh),
// console errors, page ready time.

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
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const taskId = opt("task");
const act = opt("act", null);
const label = opt("label", act ? act.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase()) : null);
const note = opt("note", null);
const idleSec = Number(opt("idle", 0));
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
await context.addInitScript((t) => { try { localStorage.setItem("paperclip.theme", t); } catch { /* ignore */ } }, theme);
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let requests = 0;
page.on("requestfinished", (r) => { if (r.url().includes("/api/")) requests += 1; });

const shots = [];
async function snap(name) {
  if (!shot) return;
  const bar = page.locator("[data-work-product-actions]").first();
  if (await bar.count()) await bar.scrollIntoViewIfNeeded();
  const file = `${shot}-${name}.png`;
  await page.screenshot({ path: file });
  shots.push(file);
}

const t0 = Date.now();
await page.goto(`${lab.url}/${lab.issuePrefix}/issues/${taskId}`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle");
const readyMs = Date.now() - t0;
await page.waitForTimeout(1500);

const bar = page.locator("[data-work-product-actions]").first();
const hasBar = (await bar.count()) > 0;
const buttons = hasBar ? await bar.locator("button").allInnerTexts() : [];
const scheduled = hasBar ? await bar.locator("[data-scheduled-at]").allInnerTexts() : [];
await snap("karte");

let clicks = null;
let outcomeMs = null;
let outcome = null;
let outcomeText = null;
if (act) {
  if (!hasBar) {
    clicks = "kein Knopf";
  } else {
    clicks = 0;
    await bar.getByRole("button", { name: label, exact: true }).click(); clicks += 1;
    if (note) await bar.getByLabel("Note for the agent").fill(note);
    await snap("bestaetigen");
    const tConfirm = Date.now();
    await bar.getByRole("button", { name: "Confirm", exact: true }).click(); clicks += 1;
    await bar.getByRole("status").waitFor({ timeout: 5000 }).then(() => snap("laeuft")).catch(() => {});
    const last = bar.locator("[data-last-action]");
    await last.waitFor({ timeout: 90000 });
    outcomeMs = Date.now() - tConfirm;
    outcome = await last.getAttribute("data-last-action");
    outcomeText = (await last.innerText()).trim();
    await page.waitForTimeout(800);
    await snap("ergebnis");
  }
}

let idleRequests = null;
if (idleSec > 0) {
  const before = requests;
  await page.waitForTimeout(idleSec * 1000);
  idleRequests = requests - before;
}

const ignorable = (e) => /favicon|Failed to load resource: the server responded with a status of 404/.test(e);
console.log(JSON.stringify({
  task: taskId, theme, width, readyMs, hasBar, buttons, scheduled,
  act, clicks, outcomeMs, outcome, outcomeText, idleSec, idleRequests,
  consoleErrors: errors.filter((e) => !ignorable(e)), consoleErrorsKnown404: errors.filter(ignorable).length,
  shots,
}, null, 2));
await browser.close();
