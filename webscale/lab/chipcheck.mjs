#!/usr/bin/env node
// How quickly does a person see what a tool call came to? Opens one task page,
// counts result chips without clicking, then after one click on
// "More run output", and lists the command cards and tool rows it found.
//   labrun webscale/lab/chipcheck.mjs --task LAB-102 [--theme dark] [--shot file.png] [--width 1440]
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

const browser = await playwright.chromium.launch();
const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: opt("shot", null) ? 2 : 1 });
await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
const consoleErrors = [];
page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 200)); });
let requests = 0;
page.on("request", (req) => { if (new URL(req.url()).pathname.startsWith("/api/")) requests += 1; });

const chips = () => page.evaluate(() => [...document.querySelectorAll("[data-tool-result-chip]")]
  .filter((el) => el.getClientRects().length > 0)
  .map((el) => ({ kind: el.getAttribute("data-tool-result-chip"), tone: el.getAttribute("data-tone"), text: el.textContent.trim() })));
const commandCards = () => page.evaluate(() => [...document.querySelectorAll("[data-testid='task-chat-inline-command']")]
  .map((el) => el.querySelector("span.font-mono")?.textContent?.trim() ?? ""));
const toolRows = () => page.evaluate(() => document.querySelectorAll("[data-testid='task-chat-tool-card']").length);

await page.goto(`${base}/${prefix}/issues/${task}`, { waitUntil: "load" });
await page.waitForTimeout(7000);
const atLoad = { requests, chips: await chips(), commandCards: await commandCards(), toolRows: await toolRows() };

let clicks = 0;
const more = page.getByRole("button", { name: "More run output" });
if (await more.count()) {
  await more.first().click();
  clicks += 1;
  await page.waitForTimeout(2500);
}
const afterOneClick = { clicks, chips: await chips(), commandCards: await commandCards(), toolRows: await toolRows() };
const shot = opt("shot", null);
if (shot) {
  const first = page.locator(opt("anchor", "[data-testid='task-chat-inline-changes']")).first();
  if (await first.count()) await first.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await page.screenshot({ path: shot });
}


// The run's tool rows (connector calls among them) sit behind the reply's "Activity" toggle.
const activity = page.getByRole("button", { name: /^.*Activity/ });
if (await activity.count()) {
  await activity.first().click();
  clicks += 1;
  await page.waitForTimeout(2000);
}
const afterTwoClicks = { clicks, chips: await chips(), toolRows: await toolRows() };

console.log(JSON.stringify({ task, theme, atLoad, afterOneClick, afterTwoClicks, consoleErrors }, null, 2));
await browser.close();
