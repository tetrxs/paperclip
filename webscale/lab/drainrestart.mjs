#!/usr/bin/env node
// Maintenance mode across a restart (G1 stage A).
//   node webscale/lab/drainrestart.mjs start     maintenance on, three tasks assigned while it is on
//   (restart the lab: lab.sh stop; lab.sh start)
//   node webscale/lab/drainrestart.mjs check     is maintenance still on, did any held task start?
//   node webscale/lab/drainrestart.mjs release   maintenance off, do all held tasks run exactly once?
// State between phases: $LAB_HOME/drainrestart.json. Prints one JSON line per phase.

import fs from "node:fs";
import path from "node:path";

const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const stateFile = path.join(labHome, "drainrestart.json");
const phase = process.argv[2];

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, {
    method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agentId = (name) => agents.find((a) => a.name === name)?.id;

async function taskState(id) {
  const issue = await api("GET", `/issues/${id}`);
  const runs = await api("GET", `/issues/${id}/runs`).catch(() => []);
  const list = Array.isArray(runs) ? runs : runs?.runs ?? [];
  return {
    identifier: issue.identifier, status: issue.status, runs: list.length,
    runStatuses: list.map((r) => r.status),
    firstRunAt: list.map((r) => r.startedAt ?? r.createdAt).filter(Boolean).sort()[0] ?? null,
  };
}

if (phase === "start") {
  await api("POST", "/instance/task-drain", {});
  const startedAt = new Date().toISOString();
  const tag = Date.now().toString(36).slice(-5);
  const tasks = [];
  for (const name of ["Mia", "Paul", "Sara"]) {
    const issue = await api("POST", `/companies/${lab.companyId}/issues`, {
      title: `Wartung gehalten ${name} (${tag})`,
      description: "Laborszenario wartung: Aufgabe kommt während des Wartungsmodus.",
      status: "todo", assigneeAgentId: agentId(name),
    });
    tasks.push(issue.id);
  }
  await sleep(5000);
  fs.writeFileSync(stateFile, JSON.stringify({ startedAt, tasks }));
  const drain = await api("GET", "/instance/task-drain");
  console.log(JSON.stringify({ phase, draining: drain.draining, tasks: await Promise.all(tasks.map(taskState)) }));
} else if (phase === "check") {
  const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  await sleep(10000);
  const drain = await api("GET", "/instance/task-drain");
  const tasks = await Promise.all(state.tasks.map(taskState));
  console.log(JSON.stringify({ phase, draining: drain.draining, startedDuringMaintenance: tasks.filter((t) => t.runStatuses.some((s) => s !== "queued")).length, tasks }));
} else if (phase === "release") {
  const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  const t0 = Date.now();
  await api("DELETE", "/instance/task-drain");
  let tasks = [];
  while (Date.now() - t0 < 90000) {
    tasks = await Promise.all(state.tasks.map(taskState));
    if (tasks.every((t) => t.status === "done")) break;
    await sleep(2000);
  }
  console.log(JSON.stringify({ phase, seconds: (Date.now() - t0) / 1000, done: tasks.filter((t) => t.status === "done").length,
    runsTotal: tasks.reduce((n, t) => n + t.runs, 0), tasks }));
} else {
  console.error("usage: drainrestart.mjs start|check|release");
  process.exit(2);
}
