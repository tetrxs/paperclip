#!/usr/bin/env node
// Watches the tasks board while agents work: how many cards show that work is
// happening, what step they name, how many API and log requests the page makes,
// and whether the live marks disappear once the runs end.
//   labrun webscale/lab/livecheck.mjs [--path /LAB/issues] [--watch 40] [--until-idle 400]
// Prints JSON. Run as the lab user while board.mjs holds live runs.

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
const base = process.env.LAB_URL || `http://127.0.0.1:${process.env.LAB_PORT || 3199}`;
const pagePath = opt("path", "/LAB/issues");
const watchSec = Number(opt("watch", 40));
const untilIdleSec = Number(opt("until-idle", 0));

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
const requests = [];
page.on("request", (req) => {
  const url = new URL(req.url());
  if (url.pathname.startsWith("/api/")) requests.push({ at: Date.now(), path: url.pathname });
});

const snapshot = () => page.evaluate(() => {
  const cards = [...document.querySelectorAll("[data-issue-row-details]")];
  return cards.map((card) => ({
    title: card.querySelector("p")?.textContent?.trim() ?? "",
    live: Boolean(card.querySelector("[class*='animate-pulse']")),
    step: card.querySelector("[data-live-step]")?.textContent?.trim() ?? null,
  }));
});

const liveRunCount = async () => {
  const companies = await (await page.request.get(`${base}/api/companies`)).json();
  const company = companies.find((c) => c.issuePrefix === pagePath.split("/")[1]) ?? companies[0];
  const runs = await (await page.request.get(`${base}/api/companies/${company.id}/live-runs`)).json();
  return runs.filter((run) => run.status === "running" && run.issueId).length;
};

const LOAD_WINDOW_MS = 10_000;
const t0 = Date.now();
await page.goto(base + pagePath, { waitUntil: "load" });
let firstStepAt = null;
while (Date.now() - t0 < LOAD_WINDOW_MS) {
  if (firstStepAt === null && (await snapshot()).some((card) => card.step)) firstStepAt = Date.now();
  await page.waitForTimeout(500);
}
const loadedAt = Date.now();
const loadRequests = requests.filter((r) => r.at <= loadedAt).length;
const serverLiveRuns = await liveRunCount();

let first = await snapshot();
const samples = [];
while (Date.now() - loadedAt < watchSec * 1000) {
  const cards = await snapshot();
  if (firstStepAt === null && cards.some((card) => card.step)) firstStepAt = Date.now();
  samples.push({ t: Math.round((Date.now() - loadedAt) / 1000), live: cards.filter((c) => c.live).length, steps: cards.filter((c) => c.step).length });
  first = cards;
  await page.waitForTimeout(2000);
}
const watchRequests = requests.filter((r) => r.at > loadedAt && r.at <= loadedAt + watchSec * 1000);
const serverLiveRunsAfterWatch = await liveRunCount();

let idle = null;
if (untilIdleSec > 0) {
  const start = Date.now();
  while (Date.now() - start < untilIdleSec * 1000) {
    const cards = await snapshot();
    if (!cards.some((card) => card.live || card.step)) {
      idle = { secondsAfterWatch: Math.round((Date.now() - start) / 1000), cards: cards.length };
      break;
    }
    await page.waitForTimeout(3000);
  }
  if (!idle) idle = { secondsAfterWatch: null, stillLive: (await snapshot()).filter((c) => c.live || c.step) };
}

const byPath = {};
for (const r of watchRequests) {
  const key = r.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id");
  byPath[key] = (byPath[key] ?? 0) + 1;
}

console.log(JSON.stringify({
  path: pagePath,
  loadWindowMs: loadedAt - t0,
  loadRequests,
  serverLiveRuns,
  serverLiveRunsAfterWatch,
  cards: first.length,
  liveCards: first.filter((c) => c.live).length,
  stepCards: first.filter((c) => c.step).length,
  steps: first.filter((c) => c.step).map((c) => `${c.title}: ${c.step}`),
  secondsToFirstStep: firstStepAt === null ? null : Math.round((firstStepAt - t0) / 100) / 10,
  watchSeconds: watchSec,
  requestsDuringWatch: watchRequests.length,
  requestsDuringWatchByPath: byPath,
  samples,
  idle,
  consoleErrors,
}, null, 2));
await browser.close();
