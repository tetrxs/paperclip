#!/usr/bin/env node
// Creates one lab task per reason a task can wait and records the known reason
// (ground truth) for webscale/lab/waitcheck.mjs. Agent-driven cases run through
// the scripted agents; the others are set up through the API.
//   labrun webscale/lab/waiting.mjs [--settle 60]
// Writes $LAB_HOME/results/waiting-<tag>.json and prints it.

import fs from "node:fs";
import path from "node:path";

const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const args = process.argv.slice(2);
const settle = Number(args[args.indexOf("--settle") + 1] || 60) * 1000;
const tag = Date.now().toString(36).slice(-5);

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, {
    method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agentId = (name) => agents.find((a) => a.name === name).id;
const lab$ = (steps) => `lab: ${JSON.stringify(steps)}`;
const create = (title, extra = {}) => api("POST", `/companies/${lab.companyId}/issues`, { title: `${title} (${tag})`, status: "todo", ...extra });

const cases = [];
const add = (expect, issue) => cases.push({ expect, id: issue.id, identifier: issue.identifier, title: issue.title });

// Agent-driven
add("approval", await create("Newsletter freigeben lassen", {
  assigneeAgentId: agentId("Mia"),
  description: lab$({ Mia: [{ text: "Entwurf steht." }, { ifNoApproval: [{ approval: { title: "Newsletter verschicken?" } }, { status: "in_review", comment: "Wartet auf Freigabe." }] }] }),
}));
add("question", await create("Post-Sprache klären", {
  assigneeAgentId: agentId("Mia"),
  description: lab$({ Mia: [{ text: "Kurze Rückfrage." }, { ask: "Soll ich den Post auf Englisch schreiben?" }] }),
}));
add("subtask", await create("Quartalsbericht zusammenstellen", {
  assigneeAgentId: agentId("Lena"),
  description: lab$({ Lena: [{ ifNoChildren: [{ subtasks: [{ title: `Zahlen besorgen (${tag})` }] }, { status: "in_progress", comment: "Warte auf die Zahlen." }] }] }),
}));
add("blocked", await create("Rechnung an Kunden schicken", {
  assigneeAgentId: agentId("Sara"),
  description: lab$({ Sara: [{ text: "Ich bereite die Rechnung vor." }, { status: "blocked", comment: "Mir fehlt der Zugang.", unblock: "Zugang zum Buchhaltungskonto freigeben" }] }),
}));
add("retry", await create("Export der Kundendaten", {
  assigneeAgentId: agentId("Emil"),
  description: lab$({ Emil: [{ text: "Ich starte den Export." }, { fail: "Export failed: connection refused" }] }),
}));

// API-driven
const first = await create("Vertrag prüfen lassen");
add("unassigned", first);
add("blocker", await create("Vertrag unterschreiben", { status: "blocked", blockedByIssueIds: [first.id] }));
cases.at(-1).blocker = first.identifier;
await api("POST", `/agents/${agentId("Paul")}/pause`, {});
add("agent_paused", await create("Pressetext korrigieren", {
  assigneeAgentId: agentId("Paul"),
  description: lab$({ Paul: [{ status: "done", comment: "Korrigiert." }] }),
}));

await new Promise((r) => setTimeout(r, settle));
for (const c of cases) c.status = (await api("GET", `/issues/${c.id}`)).status;
const out = { tag, at: new Date().toISOString(), cases };
fs.mkdirSync(path.join(labHome, "results"), { recursive: true });
fs.writeFileSync(path.join(labHome, "results", `waiting-${tag}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
// Paul stays paused so the case keeps waiting; `POST /agents/:id/resume` ends it.
