#!/usr/bin/env node
// Checks whether the board card and the top of the task page name the reason a
// task waits, against the ground truth written by webscale/lab/waiting.mjs.
//   labrun /home/lab/waitcheck.mjs --truth <waiting-*.json> [--theme dark] [--width 1440] [--shot prefix]
// Prints JSON: per case the card text, the notices above the chat and whether
// each names the right reason, plus requests and console errors.

import fs from "node:fs";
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
const truth = JSON.parse(fs.readFileSync(opt("truth"), "utf8"));
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);

// What a person must be able to read for each reason. English UI.
const NAMES = {
  approval: () => /approval/i,
  question: () => /question|confirm|answer/i,
  subtask: () => /subtask/i,
  blocked: () => /Buchhaltungskonto/i,
  // Between cycles the retry task reads "last run failed"; both name the cause.
  retry: () => /retry|resumes in|trying again|last run failed/i,
  unassigned: () => /no one|unassigned|not assigned|needs an assignee|assign/i,
  blocker: (c) => new RegExp(`blocked by|waiting (for|on) ${c.blocker ?? "LAB-"}|${c.blocker ?? "\\bLAB-x\\b"}`, "i"),
  agent_paused: () => /paused/i,
  budget: () => /budget/i,
  monitor: () => /check|monitor|looks again|next look/i,
};

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: shot ? 2 : 1 });
await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
let requests = 0;
page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) requests += 1; });

for (const c of truth.cases) {
  if (c.expect !== "blocker") continue;
  const res = await page.request.get(`${base}/api/issues/${c.id}`);
  const issue = await res.json();
  c.blocker = issue.blockedBy?.[0]?.identifier ?? null;
}

await page.goto(`${base}/LAB/issues`, { waitUntil: "load" });
await page.waitForTimeout(7000);
const boardRequests = requests;
const cardTexts = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-issue-row-details]")].map((card) => {
  const id = card.querySelector("span.font-mono")?.textContent?.trim() ?? "";
  const reason = card.querySelector("[data-waiting-reason]");
  return [id, { text: card.textContent.replace(/\s+/g, " ").trim(), reason: reason ? reason.textContent.replace(/\s+/g, " ").trim() : null }];
})));
if (shot) await page.screenshot({ path: `${shot}-board.png` });

const results = [];
for (const c of truth.cases) {
  const card = cardTexts[c.identifier] ?? null;
  const name = NAMES[c.expect](c);
  // Only the card's own text without its title counts, so a title word cannot pass.
  const cardText = card ? card.text.replace(c.title, "") : "";
  requests = 0;
  await page.goto(`${base}/LAB/issues/${c.identifier}`, { waitUntil: "load" });
  await page.waitForTimeout(5000);
  const notices = await page.evaluate(() => [...document.querySelectorAll(
    "[data-waiting-reason], [data-issue-approval-banner], [data-testid='task-chat-blocker-links'], [data-testid='task-execution-waiting'], [role='status'][aria-label='Task status'], [role='alert']",
  )].filter((el) => el.getClientRects().length).map((el) => el.textContent.replace(/\s+/g, " ").trim()).filter(Boolean));
  if (shot) await page.screenshot({ path: `${shot}-${c.expect}.png` });
  results.push({
    case: c.expect, task: c.identifier,
    card: { found: !!card, reason: card?.reason ?? null, named: name.test(cardText) },
    page: { notices, named: notices.some((t) => name.test(t)), requests },
  });
}
await browser.close();
const named = (key) => results.filter((r) => r[key].named).length;
console.log(JSON.stringify({
  tag: truth.tag, theme, width,
  cardNamed: `${named("card")}/${results.length}`,
  pageNamed: `${named("page")}/${results.length}`,
  boardRequests, consoleErrors: [...new Set(consoleErrors)], results,
}, null, 2));
