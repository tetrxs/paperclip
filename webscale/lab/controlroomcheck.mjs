#!/usr/bin/env node
// Checks how quickly a person learns, for every agent, what it does, what it cost
// today and what waits for an approval. Ground truth comes from the API.
//   labrun /home/lab/controlroomcheck.mjs --mode before|after [--theme dark] [--width 1440] [--shot prefix] [--watch 60]
// before: walks the existing pages (Agents, Live runs, Costs, Approvals) and
//         records which facts each page shows per agent.
// after:  opens the control room and compares every tile with the API.
// --watch N keeps the page open N seconds and counts requests per minute and
// the time from a run's end to the tile's state change.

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
const mode = opt("mode", "after");
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);
const watch = Number(opt("watch", 0));
const prefix = lab.issuePrefix || "LAB";

async function api(p) {
  const res = await fetch(lab.url + "/api" + p);
  if (!res.ok) throw new Error(`GET ${p} -> ${res.status}`);
  return res.json();
}

const money = (cents) => (cents > 0 && cents < 1 ? "<$0.01" : `$${(cents / 100).toFixed(2)}`);

async function truth() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [agents, runs, costs, approvals] = await Promise.all([
    api(`/companies/${lab.companyId}/agents`),
    api(`/companies/${lab.companyId}/live-runs`),
    api(`/companies/${lab.companyId}/costs/by-agent?from=${encodeURIComponent(today.toISOString())}`),
    api(`/companies/${lab.companyId}/approvals?status=pending`),
  ]);
  const ids = [...new Set(runs.map((r) => r.issueId).filter(Boolean))];
  const issues = ids.length
    ? await api(`/companies/${lab.companyId}/issues?view=index&limit=100&ids=${ids.join(",")}`)
    : [];
  const identifierById = new Map(issues.map((i) => [i.id, i.identifier]));
  return agents
    .filter((a) => a.status !== "terminated")
    .map((a) => {
      const running = runs.find((r) => r.agentId === a.id && r.status === "running");
      const cost = costs.find((c) => c.agentId === a.id)?.costCents ?? 0;
      return {
        id: a.id,
        name: a.name,
        status: a.status,
        working: Boolean(running),
        task: running?.issueId ? identifierById.get(running.issueId) ?? null : null,
        cost: money(cost),
        approvals: approvals.filter((ap) => ap.requestedByAgentId === a.id).length,
      };
    });
}

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
await context.addInitScript((t) => { try { localStorage.setItem("paperclip.theme", t); } catch { /* ignore */ } }, theme);
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let requests = 0;
page.on("request", (r) => { if (r.url().includes("/api/")) requests += 1; });

const facts = await truth();
const out = { mode, theme, width, agents: facts.length, consoleErrors: errors };

if (mode === "before") {
  // The pages a person has to visit today, and the facts each shows per agent.
  const pages = [
    ["agents", `/${prefix}/agents/all`],
    ["live", `/${prefix}/dashboard/live`],
    ["costs", `/${prefix}/activity/costs`],
    ["approvals", `/${prefix}/approvals/pending`],
  ];
  const seen = Object.fromEntries(facts.map((f) => [f.name, { state: [], task: [], cost: [], approvals: [] }]));
  let clicks = 0;
  for (const [key, url] of pages) {
    await page.goto(lab.url + url, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    clicks += 1;
    const text = await page.evaluate(() => document.body.innerText);
    for (const f of facts) {
      const near = await page.evaluate((name) => {
        // Text of the smallest row-like container around each mention of the name.
        const rows = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.textContent?.trim() !== name) continue;
          // Every ancestor that still reads as one item (under 300 characters).
          let el = node.parentElement;
          while (el && el.innerText.length < 300) {
            rows.push(el.innerText);
            el = el.parentElement;
          }
        }
        return rows.join("\n");
      }, f.name);
      const s = seen[f.name];
      if (new RegExp(f.status === "paused" ? "paused" : f.working ? "running|working|live" : "idle|active|ready", "i").test(near)) s.state.push(key);
      if (f.task && near.includes(f.task)) s.task.push(key);
      if (f.cost !== "$0.00" && near.includes(f.cost)) s.cost.push(key);
      if (key === "approvals" && f.approvals > 0 && near) s.approvals.push(key);
    }
    if (shot) await page.screenshot({ path: `${shot}-${key}.png` });
    out[`${key}Chars`] = text.length;
  }
  out.pagesVisited = pages.length;
  out.clicks = clicks;
  out.requests = requests;
  out.facts = facts;
  out.seen = seen;
  const need = (f, kind) => (kind === "task" ? Boolean(f.task) : kind === "cost" ? f.cost !== "$0.00" : kind === "approvals" ? f.approvals > 0 : true);
  let total = 0;
  let found = 0;
  for (const f of facts) for (const kind of ["state", "task", "cost", "approvals"]) {
    if (!need(f, kind)) continue;
    total += 1;
    if (seen[f.name][kind].length) found += 1;
  }
  out.factsFound = `${found}/${total}`;
} else {
  await page.goto(`${lab.url}/${prefix}/control-room`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  out.loadRequests = requests;
  const tiles = await page.$$eval("[data-control-room-tile]", (els) => els.map((el) => ({
    id: el.getAttribute("data-agent-id"),
    state: el.getAttribute("data-state"),
    text: el.innerText,
  })));
  let total = 0;
  let ok = 0;
  out.tiles = facts.map((f) => {
    const tile = tiles.find((t) => t.id === f.id);
    const checks = {
      tile: Boolean(tile),
      state: Boolean(tile) && (f.status === "paused" ? tile.state === "paused" : f.working ? tile.state === "working" : tile.state !== "working"),
      task: !f.task || Boolean(tile?.text.includes(f.task)),
      cost: Boolean(tile?.text.includes(f.cost)),
      approvals: f.approvals === 0 ? !/approval/i.test(tile?.text ?? "") || /0 approvals/i.test(tile?.text ?? "") : Boolean(tile?.text.includes(String(f.approvals))),
    };
    for (const v of Object.values(checks)) { total += 1; if (v) ok += 1; }
    return { name: f.name, truth: f, state: tile?.state ?? null, checks, text: tile?.text.replace(/\s+/g, " ").slice(0, 160) };
  });
  out.checksPassed = `${ok}/${total}`;
  out.pagesVisited = 1;
  out.clicks = 1;
  if (shot) await page.screenshot({ path: `${shot}-page.png` });
  if (args.includes("--fullscreen")) {
    await page.getByRole("button", { name: /full screen/i }).click();
    await page.waitForTimeout(800);
    out.fullscreen = await page.evaluate(() => document.fullscreenElement?.hasAttribute("data-control-room") ?? false);
    if (shot) await page.screenshot({ path: `${shot}-fullscreen.png` });
  }
  if (watch > 0) {
    const start = Date.now();
    const before = requests;
    const changes = [];
    let last = new Map(tiles.map((t) => [t.id, t.state]));
    while (Date.now() - start < watch * 1000) {
      await page.waitForTimeout(500);
      const now = await page.$$eval("[data-control-room-tile]", (els) => els.map((el) => [el.getAttribute("data-agent-id"), el.getAttribute("data-state")]));
      for (const [id, state] of now) {
        if (last.get(id) !== state) changes.push({ id, from: last.get(id), to: state, at: new Date().toISOString() });
      }
      last = new Map(now);
    }
    out.requestsPerMinute = Math.round(((requests - before) / watch) * 60);
    out.stateChanges = changes;
  }
}
out.consoleErrors = errors;
console.log(JSON.stringify(out, null, 2));
await browser.close();
