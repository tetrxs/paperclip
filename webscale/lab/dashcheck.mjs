#!/usr/bin/env node
// M8: does the dashboard answer the four daily questions without another click?
//   labrun webscale/lab/dashcheck.mjs [--width 1440] [--preset overview] [--path /dashboard]
// Truth comes from the API: what needs me = the Inbox badge (attention summary deskBadgeCount),
// what runs = tasks in progress, what finished = tasks done in the last 7 days, what is stuck =
// blocked tasks. The page answers a question when a section [data-dashboard-section=<id>] shows
// the same number in [data-dashboard-count]. Also: requests and time until the network is quiet,
// console errors, the visible metric texts. Prints one JSON line.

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
const preset = opt("preset", null);
const pagePath = opt("path", "/dashboard");

async function api(p) {
  const res = await fetch(lab.url + "/api" + p);
  if (!res.ok) throw new Error(`GET ${p} -> ${res.status}`);
  return res.json();
}

const summary = await api(`/companies/${companyId}/attention/summary`);
const issues = await api(`/companies/${companyId}/issues?view=compact`);
const weekAgo = Date.now() - 7 * 86_400_000;
const truth = {
  needsYou: summary.deskBadgeCount,
  running: issues.filter((i) => i.status === "in_progress").length,
  finished: issues.filter((i) => i.status === "done" && i.completedAt && Date.parse(i.completedAt) >= weekAgo).length,
  stuck: issues.filter((i) => i.status === "blocked").length,
};

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width, height: 900 } });
if (preset) await ctx.addInitScript(([key, value]) => localStorage.setItem(key, value), [`paperclip.dashboardPreset.${companyId}`, preset]);
const page = await ctx.newPage();
const errors = [];
let requests = 0;
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text().slice(0, 200)); });
page.on("request", (req) => { if (req.url().includes("/api/")) requests++; });
const started = Date.now();
await page.goto(`${lab.url}/${prefix}${pagePath}`, { waitUntil: "domcontentloaded" });
await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
const quietMs = Date.now() - started;
await page.waitForTimeout(1500);
const landedOn = new URL(page.url()).pathname;
const shown = {};
for (const id of Object.keys(truth)) {
  const section = page.locator(`[data-dashboard-section="${id}"]`);
  if (!(await section.count())) { shown[id] = null; continue; }
  const text = await section.locator("[data-dashboard-count]").first().innerText().catch(() => "");
  shown[id] = Number(text.replace(/[^0-9]/g, ""));
}
const sectionOrder = await page.locator("[data-dashboard-section]").evaluateAll((els) => els.map((el) => el.getAttribute("data-dashboard-section")));
const metricTexts = await page.locator("main").innerText().then((t) => t.split("\n").filter(Boolean).slice(0, 40)).catch(() => []);
await browser.close();

const answers = Object.fromEntries(Object.keys(truth).map((id) => [id, shown[id] === truth[id]]));
console.log(JSON.stringify({
  width, preset, landedOn, truth, shown, answers,
  answered: Object.values(answers).filter(Boolean).length,
  sectionOrder, apiRequests: requests, quietMs, consoleErrors: [...new Set(errors)], metricTexts,
}));
