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

// Agent-driven. Mia hangs in the lifecycle state pausing since LAB-226, so the
// approval and question cases run on Sara.
add("approval", await create("Newsletter freigeben lassen", {
  assigneeAgentId: agentId("Sara"),
  description: lab$({ Sara: [{ text: "Entwurf steht." }, { ifNoApproval: [{ approval: { title: "Newsletter verschicken?" } }, { status: "in_review", comment: "Wartet auf Freigabe." }] }] }),
}));
add("question", await create("Post-Sprache klären", {
  assigneeAgentId: agentId("Sara"),
  description: lab$({ Sara: [{ text: "Kurze Rückfrage." }, { ask: "Soll ich den Post auf Englisch schreiben?" }] }),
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

// Budget: a lab agent with a budget of one cent spends it on its first task and
// Paperclip pauses it for the budget; the task then waits for money, not for work.
let kasse = agents.find((a) => a.name === "Kasse");
if (!kasse) {
  // Same setup as seed.mjs; the API returns env values redacted, so Mia's config cannot be copied.
  const mia = await api("GET", `/agents/${agentId("Mia")}`);
  const { env: _redacted, ...config } = mia.adapterConfig ?? {};
  kasse = await api("POST", `/companies/${lab.companyId}/agents`, {
    name: "Kasse", role: "general", title: "Laboragent mit kleinem Budget",
    reportsTo: mia.reportsTo ?? null,
    adapterType: mia.adapterType,
    adapterConfig: { ...config, env: { LAB_FAKE_MODEL: "claude-sonnet-4-5", ANTHROPIC_API_KEY: "lab-placeholder-not-a-key", LAB_TRACE_FILE: path.join(labHome, "fake-claude.trace.jsonl") } },
    runtimeConfig: { heartbeat: { enabled: false, intervalSec: 0, wakeOnDemand: true } },
  });
}
await api("PATCH", `/agents/${kasse.id}/budgets`, { budgetMonthlyCents: 1 });
if (kasse.status === "paused") await api("POST", `/agents/${kasse.id}/resume`, {}).catch(() => {});
const kasseSteps = [];
for (let i = 1; i <= 4; i++) kasseSteps.push({ tool: "Bash", input: { command: `angebot ${i}` }, output: "ok" });
add("budget", await create("Angebote vergleichen", {
  assigneeAgentId: kasse.id,
  description: lab$({ Kasse: [...kasseSteps, { text: "Weiter morgen." }] }),
}));
// Monitor: the agent schedules a check later (a print shop answers in two hours).
// Paperclip schedules a monitor only on a task an agent is working on.
add("monitor", await create("Druckfreigabe abwarten", {
  assigneeAgentId: agentId("Sara"),
  status: "in_progress",
  executionPolicy: { monitor: { nextCheckAt: new Date(Date.now() + 2 * 3600_000).toISOString(), notes: "Druckerei meldet sich" } },
  description: lab$({ Sara: [{ text: "Druckdaten sind raus, ich schaue in zwei Stunden nach." }] }),
}));

await new Promise((r) => setTimeout(r, settle));
for (const c of cases) c.status = (await api("GET", `/issues/${c.id}`)).status;
const out = { tag, at: new Date().toISOString(), cases };
fs.mkdirSync(path.join(labHome, "results"), { recursive: true });
fs.writeFileSync(path.join(labHome, "results", `waiting-${tag}.json`), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
// Paul stays paused so the case keeps waiting; `POST /agents/:id/resume` ends it.
// Kasse stays paused for its budget; `PATCH /agents/:id/budgets` with a higher budget ends it.
