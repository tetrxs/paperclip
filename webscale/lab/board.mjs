#!/usr/bin/env node
// Puts a fixed, mixed board into the lab company for screenshots:
// finished tasks, tasks that stay live for --hold seconds, and waiting tasks.
// Usage: labrun webscale/lab/board.mjs [--hold 240]

import fs from "node:fs";
import path from "node:path";

const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const holdIdx = process.argv.indexOf("--hold");
const holdMs = (holdIdx >= 0 ? Number(process.argv[holdIdx + 1]) : 240) * 1000;
const tag = Date.now().toString(36).slice(-4);

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const id = (name) => agents.find((a) => a.name === name)?.id ?? null;

const live = (steps) => [...steps, { sleepMs: holdMs }, { status: "done", comment: "Fertig." }];
const TASKS = [
  { title: "Instagram-Post zur Messe", assignee: "Mia", lab: { Mia: live([{ text: "Ich entwerfe den Post." }, { tool: "mcp__notion__create_page", input: { title: "Messe-Post" }, output: "{\"id\":\"p1\"}" }, { tool: "Write", input: { file_path: "posts/messe.md" }, output: "ok" }]) } },
  { title: "Tests für Login reparieren", assignee: "Emil", lab: { Emil: live([{ tool: "Edit", input: { file_path: "src/auth/login.ts" }, output: "ok" }, { tool: "Bash", input: { command: "pnpm test auth" }, output: "Tests  41 passed (41)" }]) } },
  { title: "Rechnungen Dezember verschicken", assignee: "Sara", lab: { Sara: live([{ tool: "mcp__gmail__search", input: { q: "rechnung dezember" }, output: "12 results" }]) } },
  { title: "Newsletter prüfen", assignee: "Paul", lab: { Paul: [{ status: "done", comment: "Geprüft." }] } },
  { title: "Wochenplan schreiben", assignee: "Lena", lab: { Lena: [{ status: "done", comment: "Plan steht." }] } },
  { title: "Blogartikel Gliederung", assignee: "Mia", lab: { Mia: [{ status: "done", comment: "Gliederung fertig." }] } },
  { title: "Datenschutzerklärung aktualisieren", assignee: null, lab: {} },
  { title: "Angebot für Kunde Nord", assignee: null, lab: {} },
];
for (const t of TASKS) {
  await api("POST", `/companies/${lab.companyId}/issues`, {
    title: `${t.title} (${tag})`,
    description: `Laborboard.\n\nlab: ${JSON.stringify(t.lab)}`,
    status: t.assignee ? "todo" : "backlog",
    assigneeAgentId: t.assignee ? id(t.assignee) : null,
  });
}
console.log(`board seeded (${TASKS.length} tasks, live for ${holdMs / 1000}s), tag ${tag}`);
