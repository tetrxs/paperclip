#!/usr/bin/env node
// Experiment G3 L2: shared learnings. Emil on A and Emil on B each share a
// learning from their own task (lab step {"learning": ...}). Then Paul on B and
// Lena on A get a new task in the shared project; their prompts are checked
// for the other side's learning. Finally a person on A takes theirs back.
//   labrun webscale/lab/verbund/lernen2.mjs   (state: G3_STATE, default /home/lab/g3fw.json)
import fs from "node:fs";
const s = JSON.parse(fs.readFileSync(process.env.G3_STATE ?? "/home/lab/g3fw.json", "utf8"));
const A = { url: "http://127.0.0.1:3199", home: "/home/lab/.paperclip-lab", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8")) };
const B = { url: "http://127.0.0.1:3399", home: "/home/lab/.paperclip-lab-b", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8")) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Math.random().toString(36).slice(2, 6);
async function call(side, method, path, body) {
  const res = await fetch(side.url + "/api" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
async function until(check, ms = 120_000) {
  const start = Date.now();
  while (Date.now() - start < ms) { const v = await check(); if (v) return v; await sleep(250); }
  return null;
}
const learningsOn = async (side, linkId) => (await call(side, "GET", `/companies/${side.companyId}/federation/links/${linkId}/learnings`)).learnings;
const issuesSince = async (side, since) => {
  const list = await call(side, "GET", `/companies/${side.companyId}/issues`);
  return (Array.isArray(list) ? list : list.items ?? []).filter((i) => Date.parse(i.createdAt) >= since);
};
const promptFiles = (side) => { try { return new Set(fs.readdirSync(`${side.home}/prompts`)); } catch { return new Set(); } };
const newPrompt = async (side, before, needle) => until(() => {
  for (const f of promptFiles(side)) if (!before.has(f)) { const t = fs.readFileSync(`${side.home}/prompts/${f}`, "utf8"); if (t.includes(needle)) return t; }
  return null;
}, 120_000);

const L1 = `Learning ${tag} aus Plan 1: Steuer pro Position runden, nicht auf die Summe.`;
const L2 = `Learning ${tag} aus Plan 2: Zahlungen nach Zahlungs-ID entprellen.`;
const t0 = Date.now();
const issuesA0 = (await issuesSince(A, t0 - 1)).length, issuesB0 = (await issuesSince(B, t0 - 1)).length;
await call(A, "POST", `/companies/${A.companyId}/issues`, { title: `Plan 1 (${tag})`, projectId: s.projectA, status: "todo", assigneeAgentId: A.agents.Emil.id,
  description: `lab: ${JSON.stringify({ Emil: [{ comment: "Notiz: bleibt daheim." }, { learning: L1 }, { status: "done" }] })}` });
await call(B, "POST", `/companies/${B.companyId}/issues`, { title: `Plan 2 (${tag})`, projectId: s.projectB, status: "todo", assigneeAgentId: B.agents.Emil.id,
  description: `lab: ${JSON.stringify({ Emil: [{ learning: L2 }, { status: "done" }] })}` });
const l1OnB = await until(async () => (await learningsOn(B, s.linkB)).find((l) => l.text === L1));
const tL1 = Date.now() - t0;
const l2OnA = await until(async () => (await learningsOn(A, s.linkA)).find((l) => l.text === L2));
const tL2 = Date.now() - t0;
await sleep(3000);
const extraIssues = { A: (await issuesSince(A, t0)).length - 1, B: (await issuesSince(B, t0)).length - 1 };

// Somebody else on each side starts a task in the shared project: the learnings are in the prompt.
const beforeA = promptFiles(A), beforeB = promptFiles(B);
await call(B, "POST", `/companies/${B.companyId}/issues`, { title: `Rechnung pruefen (${tag})`, projectId: s.projectB, status: "todo", assigneeAgentId: B.agents.Paul.id,
  description: `lab: ${JSON.stringify({ Paul: [{ status: "done" }] })}` });
await call(A, "POST", `/companies/${A.companyId}/issues`, { title: `Planung (${tag})`, projectId: s.projectA, status: "todo", assigneeAgentId: A.agents.Lena.id,
  description: `lab: ${JSON.stringify({ Lena: [{ status: "done" }] })}` });
const paulPrompt = await newPrompt(B, beforeB, `Rechnung pruefen (${tag})`);
const lenaPrompt = await newPrompt(A, beforeA, `Planung (${tag})`);

// A person on A takes learning 1 back.
const tR = Date.now();
await call(A, "DELETE", `/companies/${A.companyId}/federation/links/${s.linkA}/learnings/${(await learningsOn(A, s.linkA)).find((l) => l.text === L1).id}`);
const goneOnB = await until(async () => !(await learningsOn(B, s.linkB)).some((l) => l.text === L1));
console.log(JSON.stringify({
  experiment: "lernen2", tag,
  learning1OnB: { arrived: Boolean(l1OnB), ms: tL1, author: l1OnB?.authorName, origin: l1OnB?.origin },
  learning2OnA: { arrived: Boolean(l2OnA), ms: tL2, author: l2OnA?.authorName },
  extraIssues,
  paulOnBSeesLearning1: Boolean(paulPrompt?.includes(L1)), lenaOnASeesLearning2: Boolean(lenaPrompt?.includes(L2)),
  promptsTellHowToShare: Boolean(paulPrompt?.includes("/federation/learnings")),
  noteStayedHome: !(await learningsOn(B, s.linkB)).some((l) => l.text.includes("Notiz")),
  takeBack: { goneOnB: Boolean(goneOnB), ms: Date.now() - tR },
  promptExcerpt: paulPrompt ? paulPrompt.slice(paulPrompt.indexOf("Learnings shared"), paulPrompt.indexOf("Learnings shared") + 400) : null,
}));
