#!/usr/bin/env node
// Pause and resume an agent in the middle of a long task (G1 stage B).
//   node webscale/lab/freezecheck.mjs [--agent Paul] [--pause-after 3] [--hold 10] [--restart] [--tool-ms 8000]
// With --tool-ms each tool keeps running that long (a test, a build), so the pause lands
// inside a running tool (G1 safe point).
// Creates a task with six tool steps of three seconds each, pauses the agent once the
// given step has started, waits, (optionally restarts the lab server), resumes the
// agent and waits until the task is done. Reads the scripted agent's step log
// ($LAB_HOME/fake-steps.jsonl) to count repeated steps and sessions.
// Prints one JSON line.

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const agentName = opt("agent", "Paul");
const pauseAfter = Number(opt("pause-after", 3));
const holdSec = Number(opt("hold", 10));
const restart = args.includes("--restart");
const toolMs = Number(opt("tool-ms", 0));
const stepLog = path.join(labHome, "fake-steps.jsonl");

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = (issueId) => {
  if (!fs.existsSync(stepLog)) return [];
  return fs.readFileSync(stepLog, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.key.startsWith(`${issueId}:`));
};

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agent = agents.find((a) => a.name === agentName);
const work = [{ text: "Lange Aufgabe, sechs Schritte." }];
for (let i = 1; i <= 6; i++) work.push({ tool: "Bash", input: { command: `step ${i}` }, output: `step ${i} ok`, ...(toolMs ? { runMs: toolMs, sleepMs: 200 } : { sleepMs: 3000 }) });
work.push({ status: "done", comment: "Alle sechs Schritte erledigt." });
const tag = Date.now().toString(36).slice(-5);
const issue = await api("POST", `/companies/${lab.companyId}/issues`, {
  title: `Lange Aufgabe einfrieren (${tag})`,
  description: `Laborszenario lang.\n\nlab: ${JSON.stringify({ [agentName]: work })}`,
  status: "todo", assigneeAgentId: agent.id,
});

const t0 = Date.now();
// Step index 0 is the text, so tool step N has index N.
// With --tool-ms wait for the tool itself to start (the fake logs "tool"), not the step.
const startPhase = toolMs ? "tool" : "start";
while (Date.now() - t0 < 60000 + 3 * toolMs && !steps(issue.id).some((e) => e.phase === startPhase && e.key.endsWith(`:main:${pauseAfter}`))) await sleep(300);
// With --tool-ms, pause well inside the running tool, not before it started.
if (toolMs) await sleep(Number(opt("pause-delay", 1500)));
const tPause = Date.now();
await api("POST", `/agents/${agent.id}/pause`, {});
const tPaused = Date.now();
await sleep(1500);
const runsAfterPause = await api("GET", `/issues/${issue.id}/runs`).catch(() => []);
// When does the run actually stop? With a running tool, only after the tool is done.
let tStopped = null;
while (Date.now() - tPaused < 180000) {
  const rs = await api("GET", `/issues/${issue.id}/runs`).catch(() => []);
  if (Array.isArray(rs) && !rs.some((r) => r.status === "running")) { tStopped = Date.now(); break; }
  await sleep(250);
}
const stepsBeforeResume = steps(issue.id);
await sleep(Math.max(0, holdSec * 1000 - (Date.now() - tPaused)));
if (restart) {
  execFileSync("bash", ["-c", `cd ${process.cwd()} && bash webscale/lab/lab.sh stop >/dev/null; timeout 280 bash webscale/lab/lab.sh start >/dev/null`], { stdio: "ignore" });
}
const tResume = Date.now();
await api("POST", `/agents/${agent.id}/resume`, {});
let current = issue;
while (Date.now() - tResume < 120000 + 6 * toolMs) {
  current = await api("GET", `/issues/${issue.id}`);
  if (current.status === "done") break;
  await sleep(1000);
}
const tDone = current.status === "done" ? Date.now() : null;
const runs = await api("GET", `/issues/${issue.id}/runs`).catch(() => []);
// How the work went on after the resume: the freeze resume (with its note) or a retry.
const resumedVia = [];
for (const r of Array.isArray(runs) ? runs : []) {
  const detail = await api("GET", `/heartbeat-runs/${r.id ?? r.runId}`).catch(() => null);
  if (detail && detail.status !== "cancelled") resumedVia.push(detail.contextSnapshot?.wakeReason ?? detail.invocationSource);
}
const log = steps(issue.id);
const doneByKey = {};
for (const e of log) if (e.phase === "start") doneByKey[e.key] = (doneByKey[e.key] ?? 0) + 1;
// A tool that really ran twice (the fake logs "tool" when the tool starts).
const toolRuns = {};
for (const e of log) if (e.phase === "tool") toolRuns[e.key] = (toolRuns[e.key] ?? 0) + 1;
const repeatedTools = Object.entries(toolRuns).filter(([, n]) => n > 1).map(([k, n]) => `${k.split(":").pop()}x${n}`);
const repeated = Object.entries(doneByKey).filter(([, n]) => n > 1).map(([k, n]) => `${k.split(":").pop()}x${n}`);
const activity = await api("GET", `/issues/${issue.id}/activity`).catch(() => []);
const actions = (Array.isArray(activity) ? activity : []).map((a) => a.action);
console.log(JSON.stringify({
  task: issue.identifier, agent: agentName, pauseAfter, holdSec, restart,
  runStatusesRightAfterPause: (Array.isArray(runsAfterPause) ? runsAfterPause : []).map((r) => r.status),
  runs: (Array.isArray(runs) ? runs : []).map((r) => r.status),
  sessions: [...new Set(log.map((e) => e.sessionId))].length,
  stepsStarted: log.filter((e) => e.phase === "start").length,
  repeatedSteps: repeated,
  repeatedTools,
  resumedVia,
  done: current.status === "done",
  secondsResumeToDone: tDone ? (tDone - tResume) / 1000 : null,
  secondsTotal: ((tDone ?? Date.now()) - t0) / 1000,
  pausedAtSecond: (tPause - t0) / 1000,
  toolMs,
  secondsPauseToStopped: tStopped ? (tStopped - tPaused) / 1000 : null,
  pausedStepFinishedBeforeStop: stepsBeforeResume.some((e) => e.phase === "done" && e.key.endsWith(`:main:${pauseAfter}`)),
  retryActivities: actions.filter((a) => /continued|retry/.test(a)),
  finalStatus: current.status,
}));
