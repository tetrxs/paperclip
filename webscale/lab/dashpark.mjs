#!/usr/bin/env node
// M8: agent-built dashboards parked. Turns enableResponsibilities on for the run (and back off if it was off),
// checks the company root lands on /dashboard, More lists "Agent dashboards", and it opens /responsibilities.
// --create adds one responsibility first. Count rows before and after in the DB to see data is untouched.
import fs from "node:fs";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const lab = JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8"));
const call = async (method, p, body) => { const r = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }); const t = await r.text(); return { status: r.status, body: t ? JSON.parse(t) : null }; };
const before = await call("GET", "/instance/settings/experimental");
const wasOn = before.body?.enableResponsibilities === true;
if (!wasOn) await call("PATCH", "/instance/settings/experimental", { enableResponsibilities: true });
let list = await call("GET", `/companies/${lab.companyId}/responsibilities`);
if (list.status === 200 && process.argv.includes("--create")) {
  const created = await call("POST", `/companies/${lab.companyId}/responsibilities`, { title: "Monatsabschluss pünktlich" });
  console.log("create", created.status);
  list = await call("GET", `/companies/${lab.companyId}/responsibilities`);
}
// Count via the DB in the measurement (the list response shape varies); this stays informational.
const count = (l) => Array.isArray(l.body) ? l.body.length : null;
const countBefore = count(list);
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = []; page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 160)); });
await page.goto(`${lab.url}/${lab.issuePrefix}`, { waitUntil: "domcontentloaded" });
await page.waitForTimeout(4000);
const homeLandsOn = new URL(page.url()).pathname;
await page.getByRole("button", { name: /^More/ }).first().click();
await page.waitForTimeout(800);
const moreHasAgentDashboards = await page.getByRole("menuitem", { name: /Agent dashboards/ }).count().then((n) => n > 0)
  .catch(() => false) || await page.getByText("Agent dashboards").count().then((n) => n > 0);
await page.getByText("Agent dashboards").first().click().catch(() => {});
await page.waitForTimeout(2500);
const agentDashboardsAt = new URL(page.url()).pathname;
const agentDashboardText = (await page.locator("main").innerText().catch(() => "")).includes("Monatsabschluss");
await b.close();
const countAfter = count(await call("GET", `/companies/${lab.companyId}/responsibilities`));
if (!wasOn) await call("PATCH", "/instance/settings/experimental", { enableResponsibilities: false });
console.log(JSON.stringify({ flagWasOn: wasOn, homeLandsOn, moreHasAgentDashboards, agentDashboardsAt, agentDashboardText, countBefore, countAfter, errors: [...new Set(errors)] }));
