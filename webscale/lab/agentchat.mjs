#!/usr/bin/env node
// Agents write to each other during a task (G2 stage D).
//   node webscale/lab/agentchat.mjs [--only zuarbeit,pingpong] [--wait 180]
// Scenarios, one task each, assigned to Lena:
//   zuarbeit  Lena asks Paul for numbers by mention; Paul answers in Lena's task;
//             Lena uses the answer and closes the task.
//   unteraufgabe  Lena gives Paul a subtask and blocks her task on it (Paperclip's own way).
//   frage     Lena asks Paul with a question card addressed to him and waits in_review.
//   pingpong  Lena and Paul mention each other on every wake; Paperclip must stop the loop.
// Measures per scenario: task status, seconds from request to answer and to done,
// comments by each agent, runs of Lena and Paul since the start (mention runs are
// not bound to the task), and whether Paul's run knew its task (PAPERCLIP_TASK_ID).
// Prints one JSON line.

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const waitSeconds = Number(opt("wait", 180));
const only = opt("only", null)?.split(",") ?? null;
const traceFile = path.join(labHome, "fake-claude.trace.jsonl");

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const scenarios = {
  zuarbeit: {
    Lena: [
      { ifNoCommentFrom: "Paul", then: [
        { text: "I need Paul's numbers first." },
        { comment: "Bitte schick mir die Kundenzahlen für Q3, ich baue sie in den Bericht ein.", mention: "Paul" },
      ] },
      { ifCommentFrom: "Paul", then: [
        { text: "Paul answered, using his numbers." },
        { status: "done", comment: "Bericht fertig, Pauls Zahlen sind eingebaut." },
      ] },
    ],
    onMention: { Paul: [{ text: "Looking up the numbers." }, { comment: "Q3: 120 Kunden, 8 Prozent mehr als Q2." }] },
  },
  unteraufgabe: {
    Lena: [
      { ifNoChildren: [
        { text: "Delegating the numbers to Paul." },
        { subtasks: [{ title: "Kundenzahlen Q3 für Lenas Bericht", assignee: "Paul",
          description: `Lena braucht die Kundenzahlen für Q3.\n\nlab: ${JSON.stringify({ Paul: [{ comment: "Q3: 120 Kunden, 8 Prozent mehr als Q2." }, { status: "done" }] })}` }],
          blockOnSubtasks: true, blockComment: "Warte auf Pauls Zahlen." },
      ] },
      { ifChildrenDone: [
        { text: "Paul's subtask is done, using his numbers." },
        { status: "done", comment: "Bericht fertig, Pauls Zahlen sind eingebaut." },
      ] },
    ],
  },
  frage: {
    Lena: [
      { ifNoInteractions: [
        { text: "Asking Paul." },
        { question: "Welches Quartal soll in den Bericht?", options: ["Q2", "Q3"], to: "Paul" },
        { status: "in_review", comment: "Warte auf Pauls Antwort zur Frage." },
      ] },
      { ifInteractionAnswered: [
        { text: "Paul answered the question." },
        { status: "done", comment: "Bericht fertig mit Pauls Wahl." },
      ] },
    ],
    onQuestion: { Paul: [{ text: "Answering Lena." }, { answer: "o2" }] },
  },
  pingpong: {
    Lena: [{ comment: "Paul, kannst du noch einmal schauen?", mention: "Paul" }],
    onMention: { Paul: [{ comment: "Lena, schau du bitte noch einmal.", mention: "Lena" }] },
  },
};

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const byName = Object.fromEntries(agents.map((a) => [a.name, a]));
const tag = Date.now().toString(36).slice(-5);
const result = { tag, scenarios: {} };

for (const [name, spec] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  const startedAt = new Date();
  const issue = await api("POST", `/companies/${lab.companyId}/issues`, {
    title: `Agenten ${name} (${tag})`,
    description: `Laborszenario G2 Stufe D.\n\nlab: ${JSON.stringify(spec)}`,
    status: "todo", assigneeAgentId: byName.Lena.id,
  });
  const t0 = Date.now();
  while (Date.now() - t0 < waitSeconds * 1000) {
    const current = await api("GET", `/issues/${issue.id}`);
    if (["done", "cancelled"].includes(current.status)) break;
    if (current.status === "blocked" && name !== "unteraufgabe") break;
    await sleep(2000);
  }
  await sleep(3000);
  const current = await api("GET", `/issues/${issue.id}`);
  const raw = await api("GET", `/issues/${issue.id}/comments`).catch(() => []);
  const comments = (Array.isArray(raw) ? raw : raw?.items ?? []).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const from = (agentName) => comments.filter((c) => c.authorAgentId === byName[agentName].id);
  const runsOf = async (agentName) => {
    const runs = await api("GET", `/companies/${lab.companyId}/heartbeat-runs?agentId=${byName[agentName].id}&limit=100`);
    return runs.filter((r) => new Date(r.createdAt) >= startedAt);
  };
  const lenaRuns = await runsOf("Lena");
  const paulRuns = await runsOf("Paul");
  const traces = fs.existsSync(traceFile) ? fs.readFileSync(traceFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
  const paulRunIds = new Set(paulRuns.map((r) => r.id));
  const paulTraces = traces.filter((t) => paulRunIds.has(t.runId));
  const request = from("Lena")[0];
  const answer = from("Paul")[0];
  const seconds = (a, b) => (a && b ? (new Date(b) - new Date(a)) / 1000 : null);
  result.scenarios[name] = {
    task: issue.identifier,
    status: current.status,
    commentsLena: from("Lena").length,
    commentsPaul: from("Paul").length,
    notices: comments.filter((c) => c.body.includes("[mention-wake]")).length,
    secondsRequestToAnswer: seconds(request?.createdAt, answer?.createdAt),
    secondsRequestToDone: current.status === "done" ? seconds(request?.createdAt, current.completedAt ?? current.updatedAt) : null,
    runsLena: lenaRuns.length,
    lenaWakeReasons: lenaRuns.map((r) => `${r.contextSnapshot?.wakeReason ?? r.invocationSource}:${r.status}`).reverse(),
    paulWakeReasons: paulRuns.map((r) => `${r.contextSnapshot?.wakeReason ?? r.invocationSource}:${r.status}`).reverse(),
    subtasks: (await api("GET", `/companies/${lab.companyId}/issues?parentIds=${issue.id}`).catch(() => [])).length ?? 0,
    runsPaul: paulRuns.length,
    paulRunsKnowTheTask: paulTraces.length > 0 ? paulTraces.every((t) => t.taskId === issue.id) : null,
    paulRunsOnTheTask: (await api("GET", `/issues/${issue.id}/runs`).catch(() => [])).filter((r) => r.agentId === byName.Paul.id).length,
  };
}
console.log(JSON.stringify(result));
