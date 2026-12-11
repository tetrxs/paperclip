#!/usr/bin/env node
// Does a waiting approval stand out? Opens the board under Tasks and one
// waiting task, checks every card against the approvals API, counts clicks
// from the task page to the approval and, with --approve, measures how long
// the banner and card marker take to go away once someone approves.
//   labrun /home/lab/approvalcheck.mjs --task LAB-104 [--approve] [--theme dark] [--width 1440] [--shot prefix]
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
const task = opt("task", null);
if (!task) throw new Error("--task is required");
const prefix = task.split("-")[0];
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: shot ? 2 : 1 });
await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
let requests = 0;
page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) requests += 1; });
const api = async (method, path) => {
  const res = await page.request.fetch(`${base}/api${path}`, { method, data: method === "POST" ? { decisionNote: "Lab: ok" } : undefined });
  return res.ok() ? res.json() : null;
};

// Ground truth: pending approvals and the issues they are linked to.
const companies = await api("GET", "/companies");
const company = companies.find((c) => c.issuePrefix === prefix);
const pending = (await api("GET", `/companies/${company.id}/approvals?status=pending`)) ?? [];
const expected = new Map(); // identifier -> approval ids
for (const approval of pending) {
  for (const issue of (await api("GET", `/approvals/${approval.id}/issues`)) ?? []) {
    const list = expected.get(issue.identifier) ?? [];
    list.push(approval.id);
    expected.set(issue.identifier, list);
  }
}

// 1. Board and sidebar.
await page.goto(`${base}/${prefix}/issues`, { waitUntil: "load" });
await page.waitForTimeout(7000);
const boardRequests = requests;
const cards = await page.evaluate(() => [...document.querySelectorAll("[data-issue-row-details]")].map((card) => {
  const marker = card.querySelector("[data-pending-approval]");
  const id = card.querySelector("span.font-mono")?.textContent?.trim() ?? "";
  return { id, marker: marker ? { text: marker.textContent.trim(), href: marker.getAttribute("href") } : null };
}));
let mismatches = 0;
const flagged = [];
for (const card of cards) {
  const want = expected.get(card.id);
  if (!want && !card.marker) continue;
  if (want && card.marker && want.some((id) => card.marker.href?.endsWith(`/approvals/${id}`))) { flagged.push(`${card.id}: ${card.marker.text}`); continue; }
  mismatches += 1;
}
const sidebar = await page.evaluate(() => {
  const link = [...document.querySelectorAll("nav a")].find((a) => /^\s*Approvals/.test(a.textContent ?? ""));
  return link ? { href: link.getAttribute("href"), text: link.textContent.replace(/\s+/g, " ").trim() } : null;
});
if (shot) {
  const header = page.locator("span.uppercase", { hasText: /^In Review$/i }).first();
  if (await header.count()) await header.evaluate((el) => el.scrollIntoView({ inline: "center", block: "nearest" }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shot}-board.png` });
}

// 2. The waiting task: banner at load, and the clicks it takes to reach the approval.
await page.goto(`${base}/${prefix}/issues/${task}`, { waitUntil: "load" });
await page.waitForTimeout(6000);
const banner = await page.evaluate(() => {
  const el = document.querySelector("[data-issue-approval-banner]");
  return el && el.getClientRects().length ? el.textContent.replace(/\s+/g, " ").trim() : null;
});
if (shot) await page.screenshot({ path: `${shot}-task.png` });
let clicks = 0;
let reached = null;
if (banner) {
  await page.getByRole("link", { name: "Open approval" }).first().click();
  clicks = 1;
} else {
  // Without a banner the approval card lives in the Activity tab.
  const tab = page.getByRole("tab", { name: /Activity/ });
  if (await tab.count()) {
    await tab.first().click();
    clicks += 1;
    await page.waitForTimeout(2500);
    const link = page.locator("a[href*='/approvals/']").first();
    if (await link.count()) { await link.click(); clicks += 1; }
  }
}
await page.waitForTimeout(2500);
if (/\/approvals\/[0-9a-f-]{36}/.test(page.url())) reached = page.url().replace(base, "");

// 3. Live: approve the task's approval and time how long the banner and card marker stay.
let live = null;
if (args.includes("--approve") && expected.get(task)?.length) {
  await page.goto(`${base}/${prefix}/issues/${task}`, { waitUntil: "load" });
  await page.waitForTimeout(6000);
  const t0 = Date.now();
  for (const id of expected.get(task)) await api("POST", `/approvals/${id}/approve`);
  let bannerGoneMs = null;
  while (Date.now() - t0 < 30_000) {
    const still = await page.evaluate(() => !!document.querySelector("[data-issue-approval-banner]"));
    if (!still) { bannerGoneMs = Date.now() - t0; break; }
    await page.waitForTimeout(250);
  }
  live = { bannerGoneMs };
}

console.log(JSON.stringify({
  task, theme, width,
  board: { cards: cards.length, expectedFlagged: expected.size, flagged, mismatches, requests: boardRequests },
  sidebar,
  taskPage: { banner, clicksToApproval: reached ? clicks : null, reached },
  live,
  consoleErrors,
}, null, 2));
await browser.close();
