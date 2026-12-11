#!/usr/bin/env node
// Checks the handoff timeline above the task chat against ground truth that
// webscale/lab/timeline-truth.sql writes from the database (runs and status
// changes, not the activity feed the UI reads).
//   labrun /home/lab/timelinecheck.mjs --truth <timeline-truth.json> [--theme dark] [--width 1440] [--shot prefix] [--expand]
// Per task: does the page show a timeline, do working seconds per agent, the
// order of agents and the total match (tolerance 1 s), is every wait named,
// requests on load and console errors.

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
const truth = JSON.parse(fs.readFileSync(opt("truth"), "utf8"));
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);
const TOLERANCE_MS = 1000;

const agents = await (await fetch(`${lab.url}/api/companies/${lab.companyId}/agents`)).json();
const nameById = new Map(agents.map((a) => [a.id, a.name]));

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
await context.addInitScript((t) => { try { localStorage.setItem("paperclip.theme", t); } catch { /* ignore */ } }, theme);
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let requests = 0;
page.on("request", (r) => { if (r.url().includes("/api/")) requests += 1; });

const results = [];
for (const task of truth) {
  requests = 0;
  await page.goto(`${lab.url}/${lab.issuePrefix}/issues/${task.identifier}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const found = await page.$("[data-handoff-timeline]");
  const result = { task: task.identifier, scenario: task.scenario, requests, timeline: Boolean(found) };
  if (found) {
    if (args.includes("--expand")) {
      await found.$("button").then((b) => b?.click());
      await page.waitForTimeout(300);
    }
    const segments = await page.$$eval("[data-segment-kind]", (els) => els.map((el) => ({
      kind: el.getAttribute("data-segment-kind"),
      agentId: el.getAttribute("data-agent-id"),
      ms: Number(el.getAttribute("data-ms")),
      reason: el.getAttribute("data-reason"),
    })));
    const working = {};
    const order = [];
    for (const s of segments) {
      const name = s.agentId ? nameById.get(s.agentId) : null;
      if (s.kind === "working" && name) {
        working[name] = (working[name] ?? 0) + s.ms;
        if (order[order.length - 1] !== name) order.push(name);
      }
    }
    const total = segments.reduce((sum, s) => sum + s.ms, 0);
    const waits = segments.filter((s) => s.kind === "waiting");
    const workingOk = Object.keys({ ...working, ...task.workingMs }).every((name) => Math.abs((working[name] ?? 0) - (task.workingMs[name] ?? 0)) <= TOLERANCE_MS);
    const orderOk = JSON.stringify(order) === JSON.stringify(task.workers);
    const totalOk = task.totalMs === null || Math.abs(total - task.totalMs) <= TOLERANCE_MS;
    const reviewMs = waits.filter((s) => /review|approval/i.test(s.reason ?? "")).reduce((sum, s) => sum + s.ms, 0);
    const blockedMs = waits.filter((s) => /blocked/i.test(s.reason ?? "")).reduce((sum, s) => sum + s.ms, 0);
    Object.assign(result, {
      working, order, total,
      checks: {
        working: workingOk,
        order: orderOk,
        total: totalOk,
        review: Math.abs(reviewMs - task.reviewMs) <= TOLERANCE_MS,
        blocked: task.open ? blockedMs > 0 === task.blockedMs > 0 : Math.abs(blockedMs - task.blockedMs) <= TOLERANCE_MS,
        waitsNamed: waits.every((s) => s.reason),
      },
      summary: (await found.innerText()).split("\n")[0].slice(0, 160),
    });
  }
  if (shot) await page.screenshot({ path: `${shot}-${task.identifier}.png` });
  results.push(result);
}
let total = 0;
let ok = 0;
for (const r of results) for (const v of Object.values(r.checks ?? {})) { total += 1; if (v) ok += 1; }
console.log(JSON.stringify({ theme, width, timelines: `${results.filter((r) => r.timeline).length}/${results.length}`, checksPassed: `${ok}/${total}`, consoleErrors: [...new Set(errors)], results }, null, 2));
await browser.close();
