#!/usr/bin/env node
// Checks how the task chat shows the media an agent uploaded (M4 media cards).
//   labrun /home/lab/mediacheck.mjs --task LAB-188 [--theme dark] [--width 1440] [--shot prefix]
// Data: `measure.mjs medien` (two banner versions, a PDF, a video and a screenshot).
// Per attachment of the task: is it visible in the chat without a click
// (image at least 120 px wide, video player at least 200 px wide, PDF
// preview at least 200 px tall), is an image cropped, how many clicks does it
// take to see both banner versions, does the comparison slider answer the
// keyboard, page load time until the last comment shows, bytes and requests
// on load, console errors.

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
const taskId = opt("task");
const theme = opt("theme", "light");
const width = Number(opt("width", 1440));
const shot = opt("shot", null);

const issue = await (await fetch(`${lab.url}/api/issues/${taskId}`)).json();
const attachments = await (await fetch(`${lab.url}/api/issues/${issue.id}/attachments`)).json();

// The "chromium" channel uses Chrome's new headless mode, which ships the PDF viewer.
const browser = await playwright.chromium.launch({ channel: "chromium" });
const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 2 });
await context.addInitScript((t) => { try { localStorage.setItem("paperclip.theme", t); } catch { /* ignore */ } }, theme);
const page = await context.newPage();
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
let requests = 0;
let attachmentBytes = 0;
let totalBytes = 0;
page.on("requestfinished", async (r) => {
  if (r.url().includes("/api/")) requests += 1;
  const sizes = await r.sizes().catch(() => null);
  if (!sizes) return;
  totalBytes += sizes.responseBodySize;
  if (r.url().includes("/api/attachments/")) attachmentBytes += sizes.responseBodySize;
});

const t0 = Date.now();
await page.goto(`${lab.url}/${lab.issuePrefix}/issues/${taskId}`, { waitUntil: "domcontentloaded" });
await page.getByText("sind angehängt", { exact: false }).last().waitFor({ timeout: 20000 });
const readyMs = Date.now() - t0;
await page.waitForLoadState("networkidle");
await page.waitForTimeout(1500);

// Bring every media element into view once, as a reader scrolling the thread would.
for (const selector of ["[data-testid=task-chat-image-grid]", "[data-pdf-preview]", "[data-video-preview]", "[data-before-after]"]) {
  const el = await page.$(selector);
  if (el) { await el.scrollIntoViewIfNeeded(); await page.waitForTimeout(400); }
}
await page.waitForTimeout(800);

const media = await page.evaluate((list) => list.map((a) => {
  const path = a.contentPath;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) };
  };
  const type = a.contentType.startsWith("image/") ? "image" : a.contentType.startsWith("video/") ? "video" : a.contentType === "application/pdf" ? "pdf" : "other";
  let shown = false;
  let cropped = null;
  let size = null;
  if (type === "image") {
    const imgs = [...document.querySelectorAll("img")].filter((img) => img.getAttribute("src")?.startsWith(path));
    for (const img of imgs) {
      const s = visible(img);
      if (s.w < 120) continue;
      shown = true;
      size = s;
      const fit = getComputedStyle(img).objectFit;
      const natural = img.naturalWidth / Math.max(1, img.naturalHeight);
      const box = s.w / Math.max(1, s.h);
      const crop = fit === "cover" && Math.abs(natural - box) / natural > 0.05;
      cropped = cropped === null ? crop : cropped && crop;
    }
  } else if (type === "video") {
    const v = [...document.querySelectorAll("video")].find((el) => el.getAttribute("src") === path && visible(el).w >= 200);
    if (v) { shown = true; size = visible(v); }
  } else if (type === "pdf") {
    const o = [...document.querySelectorAll("object,iframe,embed")].find((el) => (el.getAttribute("data") || el.getAttribute("src") || "").startsWith(path) && visible(el).h >= 200);
    if (o) { shown = true; size = visible(o); }
  }
  return { file: a.originalFilename, type, shown, cropped, size };
}), attachments);

// Clicks until both banner versions have been seen.
let compare = { clicks: null, sideBySide: false, keyboard: false };
const slider = await page.$("[data-before-after] input[type=range]");
if (slider) {
  const clip = () => page.$eval("[data-before-layer]", (el) => el.style.clipPath);
  const start = await clip();
  await slider.focus();
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowLeft");
  const moved = await clip();
  compare = { clicks: 0, sideBySide: true, keyboard: start !== moved, clipBefore: start, clipAfter: moved };
} else {
  // Without a slider: open banner-v1 in the gallery, then step to banner-v2.
  const tile = page.getByText("banner-v1.png", { exact: true }).first();
  let clicks = 0;
  if (await tile.count()) {
    await tile.click(); clicks += 1;
    await page.waitForTimeout(500);
    const dialog = await page.$("[role=dialog]");
    if (dialog) {
      for (let i = 0; i < 6; i++) {
        const showsV2 = await page.evaluate(() => [...document.querySelectorAll("[role=dialog] img")].some((img) => img.getBoundingClientRect().width > 200 && /banner-v2/.test(img.alt + document.querySelector("[role=dialog]").textContent)));
        if (showsV2) break;
        await page.keyboard.press("ArrowRight"); clicks += 1;
        await page.waitForTimeout(300);
      }
    }
    await page.keyboard.press("Escape");
  }
  compare = { clicks, sideBySide: false, keyboard: false };
}

const shots = [];
if (shot) {
  for (const [name, selector] of [["bilder", "[data-testid=task-chat-image-grid]"], ["pdf", "[data-pdf-preview]"], ["video", "[data-video-preview]"]]) {
    const el = await page.$(selector);
    if (!el) continue;
    await el.evaluate((node) => node.scrollIntoView({ block: "center" }));
    await page.waitForTimeout(600);
    const file = `${shot}-${name}.png`;
    await page.screenshot({ path: file });
    shots.push(file);
  }
}

const summary = {
  task: taskId,
  theme,
  width,
  shown: `${media.filter((m) => m.shown).length}/${media.length}`,
  croppedImages: media.filter((m) => m.cropped).length,
  media,
  compare,
  readyMs,
  requests,
  attachmentKb: Math.round(attachmentBytes / 1024),
  totalKb: Math.round(totalBytes / 1024),
  consoleErrors: errors,
  shots,
};
console.log(JSON.stringify(summary, null, 2));
await browser.close();
