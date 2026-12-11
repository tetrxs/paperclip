#!/usr/bin/env node
// Can a person see on the board what each task produced? Reads the board cards
// and checks every card against the per-task routes Paperclip already had
// (documents, attachments, work products).
//   labrun webscale/lab/outcomecheck.mjs [--path /LAB/issues]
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
const SYSTEM_DOCS = new Set(["continuation-summary"]);

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
let requests = 0;
page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) requests += 1; });
const api = async (path) => {
  const res = await page.request.get(`${base}/api${path}`);
  return res.ok() ? res.json() : [];
};

await page.goto(base + boardPath, { waitUntil: "load" });
await page.waitForTimeout(8000);
const boardRequests = requests;
const cards = await page.evaluate(() => [...document.querySelectorAll("[data-issue-row-details]")]
  .filter((card) => card.querySelector("span.font-mono"))
  .map((card) => ({
    id: card.getAttribute("data-issue-row-details"),
    identifier: card.querySelector("span.font-mono")?.textContent?.trim() ?? "",
    footer: card.querySelector("[data-outcome-summary]")?.textContent?.trim() ?? null,
  })));

const checked = [];
for (const card of cards) {
  const [docs, attachments, products] = await Promise.all([
    api(`/issues/${card.id}/documents`),
    api(`/issues/${card.id}/attachments`),
    api(`/issues/${card.id}/work-products`),
  ]);
  const realProducts = (Array.isArray(products) ? products : [])
    .filter((p) => p.status !== "archived" && !(p.type === "artifact" && p.provider === "paperclip"));
  const docCount = (Array.isArray(docs) ? docs : []).filter((d) => !SYSTEM_DOCS.has(d.key)).length
    + realProducts.filter((p) => p.type === "document").length;
  const attachmentCount = Array.isArray(attachments) ? attachments.length : 0;
  const prCount = realProducts.filter((p) => p.type === "pull_request").length;
  const hasOutput = docCount + attachmentCount + realProducts.length > 0;
  const problems = [];
  if (hasOutput && !card.footer) problems.push("missing footer");
  if (!hasOutput && card.footer) problems.push("footer without output");
  if (card.footer && docCount > 0 && !card.footer.includes(`${docCount} doc`)) problems.push(`expected ${docCount} docs`);
  if (card.footer && prCount > 0 && !card.footer.includes(`${prCount} PR`)) problems.push(`expected ${prCount} PR`);
  checked.push({ identifier: card.identifier, footer: card.footer, docs: docCount, attachments: attachmentCount, workProducts: realProducts.length, problems });
}

console.log(JSON.stringify({
  board: {
    requests: boardRequests,
    cards: cards.length,
    cardsWithOutput: checked.filter((c) => c.docs + c.attachments + c.workProducts > 0).length,
    cardsShowingOutput: checked.filter((c) => c.footer).length,
    mismatches: checked.filter((c) => c.problems.length > 0),
    examples: checked.filter((c) => c.footer).slice(0, 6).map((c) => `${c.identifier}: ${c.footer}`),
  },
  consoleErrors,
}, null, 2));
await browser.close();
