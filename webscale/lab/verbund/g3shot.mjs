#!/usr/bin/env node
// Screenshots of the built-in federation (G3) on lab A and lab B.
//   labrun webscale/lab/verbund/g3shot.mjs <taskOnA> <conversationOnB>
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [taskA, issueB] = process.argv.slice(2);
const s = JSON.parse(fs.readFileSync("/home/lab/g3.json", "utf8"));
const out = "/home/lab/shots";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const pages = [
  ["partnersA", `http://127.0.0.1:3199/LAB/projects/${s.projectA}/federation`],
  ["partnersB", `http://127.0.0.1:3399/LAB/projects/${s.projectB}/federation`],
  ["agentsA", "http://127.0.0.1:3199/LAB/agents"],
  ["standinA", `http://127.0.0.1:3199/LAB/agents/${s.paulOnA}`],
  ["taskA", `http://127.0.0.1:3199/LAB/issues/${taskA}`],
  ["conversationB", `http://127.0.0.1:3399/LAB/issues/${issueB}`],
];
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "narrow"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: theme, deviceScaleFactor: 1 });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${theme}/${tag} ${page.url().slice(22, 70)}: ${m.text().slice(0, 160)}`); });
    page.on("pageerror", (e) => errors.push(`${theme}/${tag} pageerror: ${String(e).slice(0, 160)}`));
    await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
    for (const [name, url] of pages) {
      await page.goto(url, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}/g3p-${name}-${theme}-${tag}.png`, fullPage: name.startsWith("partners") });
    }
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ shots: fs.readdirSync(out).filter((f) => f.startsWith("g3p-")).length, errors }));
