#!/usr/bin/env node
// M7: is everything that needs a person in one place? Run as the lab user:
//   labrun webscale/lab/inboxcheck.mjs [--seed 2] [--width 1440]
// --seed N creates N tasks for Paul that each ask the board for an approval and wait.
// Compares, for every pending approval: listed by /approvals, in the Inbox feed (view mine),
// visible on the Inbox page; then the sidebar entries and their counts. Prints one JSON line.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const companyId = lab.companyId;
const prefix = lab.issuePrefix ?? "LAB";
const width = Number(opt("width", 1440));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const pendingApprovals = async () => (await api("GET", `/companies/${companyId}/approvals?status=pending`)) ?? [];

const seed = Number(opt("seed", 0));
if (seed > 0) {
  const tag = Math.random().toString(36).slice(2, 7);
  const before = (await pendingApprovals()).length;
  const directive = { Paul: [
    { ifNoApproval: [{ text: "Entwurf fertig." }, { approval: { title: `Rechnung freigeben (${tag})`, summary: "Betrag 480 Euro." } }, { status: "in_review", comment: "Wartet auf Freigabe." }] },
    { ifApproved: [{ status: "done", comment: "Freigegeben und verschickt." }] },
  ] };
  for (let i = 0; i < seed; i++) {
    await api("POST", `/companies/${companyId}/issues`, { title: `Rechnung ${i + 1} (${tag})`, status: "todo",
      assigneeAgentId: lab.agents.Paul.id, description: `lab: ${JSON.stringify(directive)}` });
  }
  for (let t = 0; t < 120 && (await pendingApprovals()).length < before + seed; t++) await sleep(1000);
}

const approvals = await pendingApprovals();
const feed = await api("GET", `/companies/${companyId}/attention?view=mine`);
const items = feed?.items ?? feed ?? [];
const feedApprovalIds = new Set(items.filter((item) => item.sourceKind === "approval").map((item) => item.subject?.id));
const badges = await api("GET", `/companies/${companyId}/sidebar-badges`);

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width, height: 900 } })).newPage();
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text().slice(0, 200)); });
await page.goto(`${lab.url}/${prefix}/decisions`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
await page.waitForTimeout(2000);
const pageText = await page.locator("main").innerText().catch(() => "");
const nav = page.locator('nav[aria-label="Workspace navigation"]');
const navEntries = await nav.locator("a").evaluateAll((els) => els.filter((el) => el.offsetParent !== null)
  .map((el) => (el.textContent || "").trim()).filter(Boolean));
const inboxEntry = navEntries.find((label) => /^Inbox/.test(label)) ?? null;
const approvalsEntry = navEntries.find((label) => /^Approvals/.test(label)) ?? null;
// Agent results and problems (G2 messageKind) shown in the Inbox.
const agentUpdateCards = await page.locator("[data-agent-update]").count();
const agentUpdatesApi = await api("GET", `/companies/${companyId}/agent-updates`);
// Where the old approval list leads now.
await page.goto(`${lab.url}/${prefix}/approvals/pending`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(2500);
const approvalsListLandsOn = new URL(page.url()).pathname;
await browser.close();

const rows = approvals.map((approval) => {
  const title = approval.payload?.title ?? approval.type;
  return { id: approval.id, title, inFeed: feedApprovalIds.has(approval.id), onInboxPage: pageText.includes(title) };
});
const places = (row) => 1 + (row.inFeed || row.onInboxPage ? 1 : 0); // /approvals always lists it
console.log(JSON.stringify({
  width,
  pendingApprovals: approvals.length,
  inInboxFeed: rows.filter((row) => row.inFeed).length,
  onInboxPage: rows.filter((row) => row.onInboxPage).length,
  approvalsOnlyUnderApprovals: rows.filter((row) => !row.inFeed && !row.onInboxPage).map((row) => row.title),
  sidebar: { inbox: inboxEntry, approvals: approvalsEntry },
  badgeApprovals: badges?.approvals ?? null,
  placesPerApproval: rows.length ? Math.max(...rows.map(places)) - (approvalsEntry ? 0 : 1) : null,
  agentUpdates: { api: Array.isArray(agentUpdatesApi) ? agentUpdatesApi.length : null, cards: agentUpdateCards },
  approvalsListLandsOn,
  consoleErrors: [...new Set(errors)],
}));
