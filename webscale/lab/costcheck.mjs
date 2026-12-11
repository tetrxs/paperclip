#!/usr/bin/env node
// Where can a person see what a task cost? Reads the board cards and one task
// page, and checks every shown amount against the server's issue cost summary.
//   labrun webscale/lab/costcheck.mjs [--path /LAB/issues] [--task LAB-1]
// Prints JSON. Run as the lab user.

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
const boardPath = opt("path", "/LAB/issues");
const prefix = boardPath.split("/")[1];

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
let requests = 0;
page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) requests += 1; });

const api = async (path) => (await page.request.get(`${base}/api${path}`)).json();
const companies = await api("/companies");
const company = companies.find((c) => c.issuePrefix === prefix) ?? companies[0];

await page.goto(base + boardPath, { waitUntil: "load" });
await page.waitForTimeout(8000);
const boardRequests = requests;
// Board cards only: the hidden list view carries the same row attribute.
const cards = await page.evaluate(() => [...document.querySelectorAll("[data-issue-row-details]")]
  .filter((card) => card.querySelector("span.font-mono"))
  .map((card) => ({
    id: card.getAttribute("data-issue-row-details"),
    identifier: card.querySelector("span.font-mono")?.textContent?.trim() ?? "",
    cost: card.querySelector("[title^='Recorded cost']")?.textContent?.trim() ?? null,
  })));

const toLabel = (cents) => (cents <= 0 ? null : cents < 1 ? "<$0.01" : `$${(cents / 100).toFixed(2)}`);
const checked = [];
for (const card of cards) {
  const summary = await api(`/issues/${card.id}/cost-summary`);
  checked.push({ identifier: card.identifier, shown: card.cost, expected: toLabel(summary.costCents ?? 0) });
}
const withCost = checked.filter((c) => c.expected);
const mismatches = checked.filter((c) => c.shown !== c.expected);

// One task page: does the run summary say what the run cost?
const taskRef = opt("task", withCost[0]?.identifier ?? null);
let task = null;
if (taskRef) {
  requests = 0;
  await page.goto(`${base}/${prefix}/issues/${taskRef}`, { waitUntil: "load" });
  await page.waitForTimeout(6000);
  const text = await page.evaluate(() => document.body.innerText);
  task = {
    ref: taskRef,
    requests,
    dollarAmounts: [...new Set(text.match(/<?\$\d+\.\d{2}/g) ?? [])],
    runSummaries: (text.match(/(Worked|Stopped)[^\n]*/g) ?? []).slice(0, 5),
  };
}

console.log(JSON.stringify({
  board: {
    requests: boardRequests,
    cards: cards.length,
    cardsWithKnownCost: withCost.length,
    cardsShowingCost: checked.filter((c) => c.shown).length,
    mismatches,
  },
  task,
  consoleErrors,
}, null, 2));
await browser.close();
