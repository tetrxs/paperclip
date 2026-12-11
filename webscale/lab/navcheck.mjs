#!/usr/bin/env node
// M6: measures the coordinator sidebar. Run as the lab user:
//   labrun webscale/lab/navcheck.mjs [--seed] [--width 1440]
// --seed creates two projects with unassigned tasks in several statuses (no agent is woken;
// in_progress and in_review need an assignee, so the seed uses the other statuses).
// Prints one JSON line: labels of the top entries, clicks to Dashboard, Tasks, Inbox,
// Chat and to a task inside a project (counted by actually clicking), API requests
// while loading, and console errors.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let playwright;
for (const candidate of ["playwright", "/opt/node-tools/node_modules/playwright"]) {
  try { playwright = require(candidate); break; } catch { /* try next */ }
}
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const base = lab.url;
const width = Number(opt("width", 1440));

async function api(method, p, body) {
  const res = await fetch(base + "/api" + p, { method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const companyId = lab.companyId;
if (args.includes("--seed")) {
  const projects = await api("GET", `/companies/${companyId}/projects`);
  const plan = [
    { name: "Social Media", tasks: [["Post zum Launch", "backlog"], ["Bilder für Instagram", "todo"], ["Wochenplan Januar", "cancelled"], ["Story Umfrage", "done"]] },
    { name: "Buchhaltung", tasks: [["Belege Dezember", "todo"], ["Umsatzsteuer Q4", "blocked"], ["Rechnung Kunde A", "done"]] },
  ];
  for (const entry of plan) {
    let project = projects.find((p) => p.name === entry.name);
    if (!project) project = await api("POST", `/companies/${companyId}/projects`, { name: entry.name });
    for (const [title, status] of entry.tasks) {
      await api("POST", `/companies/${companyId}/issues`, { title, status, projectId: project.id });
    }
  }
}

const browser = await playwright.chromium.launch();
const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 });
const page = await context.newPage();
const errors = [];
let apiRequests = 0;
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text().slice(0, 200)); });
page.on("pageerror", (err) => errors.push(`pageerror: ${String(err.message).slice(0, 200)}`));
page.on("request", (req) => { if (req.url().includes("/api/")) apiRequests++; });
const prefix = `/${lab.issuePrefix ?? "LAB"}`;
const nav = () => page.locator('nav[aria-label="Workspace navigation"]');

async function load() {
  await page.goto(base + prefix + "/issues", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

await load();
const requestsOnLoad = apiRequests;
const topLabels = await nav().locator(".design-sidebar-primary").first()
  .locator(":scope > a, :scope > button, :scope > div > a, :scope > div > button, :scope > div > div > a")
  .evaluateAll((els) => els.filter((el) => el.offsetParent !== null).map((el) => (el.getAttribute("aria-label") || el.textContent || "").trim()).filter(Boolean));
const sections = await nav().locator("[data-slot=sidebar-section-label], h2, h3").allTextContents().catch(() => []);

// Clicks to a destination: 1 if the sidebar shows it directly, 2 through More, null if neither.
async function clicksTo(label, urlPart) {
  await load();
  const direct = nav().getByRole("link", { name: new RegExp(`^${label}`) }).first();
  if (await direct.isVisible().catch(() => false)) {
    await direct.click();
    await page.waitForURL(`**${urlPart}**`, { timeout: 5000 }).catch(() => {});
    return page.url().includes(urlPart) ? 1 : null;
  }
  const more = page.getByRole("button", { name: "More workspace pages" });
  if (!(await more.isVisible().catch(() => false))) return null;
  await more.click();
  const item = page.getByRole("link", { name: new RegExp(`^${label}`) }).last();
  if (!(await item.isVisible().catch(() => false))) return null;
  await item.click();
  await page.waitForURL(`**${urlPart}**`, { timeout: 5000 }).catch(() => {});
  return page.url().includes(urlPart) ? 2 : null;
}

// Clicks to the newest task in project "Social Media": through the sidebar folder if there
// is one, otherwise More > Projects > project > task.
async function clicksToProjectTask() {
  await load();
  let clicks = 0;
  const folder = nav().getByRole("button", { name: /Social Media/ }).first();
  if (await folder.isVisible().catch(() => false)) {
    await folder.click(); clicks++;
    const task = nav().getByRole("link", { name: /Post zum Launch|Bilder für Instagram|Wochenplan Januar|Story Umfrage/ }).first();
    await task.waitFor({ timeout: 5000 }).catch(() => {});
    if (!(await task.isVisible().catch(() => false))) return null;
    await task.click(); clicks++;
  } else {
    const viaMore = await clicksTo("Projects", "/projects");
    if (!viaMore) return null;
    clicks += viaMore;
    const project = page.getByRole("link", { name: /Social Media/ }).first();
    await project.waitFor({ timeout: 5000 }).catch(() => {});
    await project.click(); clicks++;
    await page.waitForTimeout(1500);
    const tasksTab = page.getByRole("link", { name: /^Tasks|^Issues/ }).last();
    const task = page.getByRole("link", { name: /Post zum Launch|Bilder für Instagram|Wochenplan Januar|Story Umfrage/ }).first();
    if (!(await task.isVisible().catch(() => false)) && await tasksTab.isVisible().catch(() => false)) { await tasksTab.click(); clicks++; }
    await task.waitFor({ timeout: 5000 }).catch(() => {});
    if (!(await task.isVisible().catch(() => false))) return null;
    await task.click(); clicks++;
  }
  await page.waitForURL("**/issues/**", { timeout: 5000 }).catch(() => {});
  return page.url().includes("/issues/") ? clicks : null;
}

const result = {
  width,
  topLabels,
  sections,
  requestsOnLoad,
  clicks: {
    dashboard: await clicksTo("Dashboard", "/dashboard"),
    tasks: await clicksTo("Tasks", "/issues"),
    inbox: await clicksTo("Inbox", "/decisions"),
    chat: await clicksTo("Chat", "/chats"),
    projectTask: await clicksToProjectTask(),
  },
  consoleErrors: [...new Set(errors)],
};
console.log(JSON.stringify(result));
await browser.close();
