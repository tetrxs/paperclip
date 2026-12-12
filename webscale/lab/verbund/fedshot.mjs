#!/usr/bin/env node
// Screenshots for the G3 concept: how a stand-in looks on server A today.
//   labrun webscale/lab/verbund/fedshot.mjs <issueIdentifierOnA> <issueIdentifierOnB>
import { createRequire } from "node:module";
import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const [idA, idB] = process.argv.slice(2);
const out = "/home/lab/shots";
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
for (const theme of ["light", "dark"]) {
  for (const [w, h, tag] of [[1440, 900, "desk"], [390, 844, "narrow"]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, colorScheme: theme });
    page.on("console", (m) => { if (m.type() === "error") errors.push(`${theme}/${tag}: ${m.text().slice(0, 160)}`); });
    await page.addInitScript((t) => localStorage.setItem("paperclip.theme", t), theme);
    for (const [name, url] of [["agents", "http://127.0.0.1:3199/LAB/agents"], ["threadA", `http://127.0.0.1:3199/LAB/issues/${idA}`], ["threadB", `http://127.0.0.1:3399/LAB/issues/${idB}`]]) {
      await page.goto(url, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${out}/g3-${name}-${theme}-${tag}.png`, fullPage: false });
    }
    await page.close();
  }
}
await browser.close();
console.log(JSON.stringify({ shots: fs.readdirSync(out).filter((f) => f.startsWith("g3-")).length, errors }));
