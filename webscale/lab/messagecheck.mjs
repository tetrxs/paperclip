#!/usr/bin/env node
// Agent messages and open questions reach the responsible person (G2 stage A).
//   node webscale/lab/messagecheck.mjs [--agent Paul] [--bundle-wait 0]
// Needs the fake Discord (fake-discord.mjs) and a linked board account (discord-link.mjs).
// Runs six scenarios, one task each, with the scripted agent:
//   frage     a question card with two options
//   ergebnis  a result message
//   problem   a problem message
//   kommentar an ordinary comment (must stay quiet)
//   lage      eight status updates in a row (one now, the rest bundled after 10 minutes)
//   flut      twenty problem messages (at most six go out)
// Counts the DMs per task, the seconds from comment or question to DM, the runs per
// task, and whether each DM carries the task link and the options. With
// --bundle-wait <seconds> it waits that long afterwards for the bundled status DM.
// --only frage,ergebnis runs just those scenarios. Prints one JSON line.

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const agentName = opt("agent", "Paul");
const bundleWait = Number(opt("bundle-wait", 0));
const dmFile = path.join(labHome, "discord-dms.jsonl");

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, { method, headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dms = () => (fs.existsSync(dmFile) ? fs.readFileSync(dmFile, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

const status = (n) => Array.from({ length: n }, (_, i) => ({ comment: `Zwischenstand ${i + 1} von ${n}: Abschnitt ${i + 1} steht.`, messageKind: "status" }));
const flood = Array.from({ length: 20 }, (_, i) => ({ comment: `Problem ${i + 1}: Quelle antwortet nicht.`, messageKind: "problem" }));
const scenarios = {
  frage: [{ text: "Brauche eine Entscheidung." }, { question: "Welcher Ton passt zum Beitrag?", options: ["Locker", "Sachlich"] }, { status: "in_review" }],
  ergebnis: [{ text: "Arbeite." }, { comment: "Der Entwurf ist fertig und liegt als Dokument an der Aufgabe.", messageKind: "result" }, { status: "done" }],
  problem: [{ text: "Arbeite." }, { comment: "Ich komme nicht an die Bildbibliothek, der Zugang wurde entzogen.", messageKind: "problem" }, { status: "done" }],
  kommentar: [{ text: "Arbeite." }, { comment: "Notiz für mich: Abschnitt 2 noch kürzen." }, { status: "done" }],
  lage: [{ text: "Lange Aufgabe." }, ...status(8), { status: "done" }],
  flut: [{ text: "Viele Probleme." }, ...flood, { status: "done" }],
};

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agent = agents.find((a) => a.name === agentName);
const tag = Date.now().toString(36).slice(-5);
const startedAt = new Date();
const tasks = {};
const only = opt("only", null)?.split(",") ?? null;
for (const [name, steps] of Object.entries(scenarios)) {
  if (only && !only.includes(name)) continue;
  tasks[name] = await api("POST", `/companies/${lab.companyId}/issues`, {
    title: `Nachricht ${name} (${tag})`,
    description: `Laborszenario G2.\n\nlab: ${JSON.stringify({ [agentName]: steps })}`,
    status: "todo", assigneeAgentId: agent.id,
  });
  // One task at a time keeps the agent's runs apart.
  const t0 = Date.now();
  while (Date.now() - t0 < 120000) {
    const current = await api("GET", `/issues/${tasks[name].id}`);
    if (["done", "in_review", "blocked"].includes(current.status)) break;
    await sleep(1000);
  }
  await sleep(1500);
}
if (bundleWait > 0) await sleep(bundleWait * 1000);
await sleep(2000);

const result = { agent: agentName, tag, scenarios: {} };
const all = dms().filter((d) => new Date(d.at) >= startedAt);
for (const [name, issue] of Object.entries(tasks)) {
  const mine = all.filter((d) => d.content.includes(issue.identifier));
  const comments = await api("GET", `/issues/${issue.id}/comments`).catch(() => []);
  const list = Array.isArray(comments) ? comments : comments?.items ?? [];
  const interactions = await api("GET", `/issues/${issue.id}/interactions`).catch(() => []);
  const ixList = Array.isArray(interactions) ? interactions : interactions?.items ?? [];
  const firstSource = name === "frage" ? ixList[0]?.createdAt : list.filter((c) => c.authorAgentId).map((c) => c.createdAt).sort()[0];
  const kinds = mine.map((d) => d.content.split("\n")[0].replace(issue.identifier, "#").replace(issue.title, "").trim());
  const runs = await api("GET", `/issues/${issue.id}/runs`).catch(() => []);
  result.scenarios[name] = {
    task: issue.identifier,
    dms: mine.length,
    headlines: kinds,
    secondsToFirstDm: firstSource && mine[0] ? (new Date(mine[0].at) - new Date(firstSource)) / 1000 : null,
    linkInEveryDm: mine.every((d) => d.content.includes(`/issues/${issue.identifier}`)),
    optionsInDm: name === "frage" ? mine.some((d) => d.content.includes("1. Locker") && d.content.includes("2. Sachlich")) : undefined,
    buttons: name === "frage" ? mine.flatMap((d) => d.buttons ?? []).map((b) => b.label) : undefined,
    buttonsNameTheQuestion: name === "frage" ? mine.flatMap((d) => d.buttons ?? []).every((b, i) => b.id === `pcbn:${ixList[0]?.id}:${i}`) : undefined,
    dmIds: mine.map((d) => d.id ?? null),
    runs: (Array.isArray(runs) ? runs : []).length,
  };
}
console.log(JSON.stringify(result));
