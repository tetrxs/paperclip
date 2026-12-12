#!/usr/bin/env node
// G3 product run across lab A (3199) and lab B (3399), with the built-in
// federation (no bridge). Run as the lab user:
//   labrun webscale/lab/verbund/g3run.mjs setup      pair a project on A with one on B
//   labrun webscale/lab/verbund/g3run.mjs frage      Lena on A asks "AB · Paul" with a file; Paul answers
//   labrun webscale/lab/verbund/g3run.mjs unshared   Sara on A (not shared) asks; nothing travels
//   labrun webscale/lab/verbund/g3run.mjs pingpong   Lena and Paul answer each other until the hop limit
//   labrun webscale/lab/verbund/g3run.mjs pause      B pauses: A's message waits, arrives after resume
// State: /home/lab/g3.json. Prints one JSON line per scenario.

import fs from "node:fs";

const STATE = "/home/lab/g3.json";
const A = { url: "http://127.0.0.1:3199", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8")) };
const B = { url: "http://127.0.0.1:3399", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8")) };
const scenario = process.argv[2];
const WAIT = Number(process.argv[3] ?? 150) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Math.random().toString(36).slice(2, 6);

async function call(side, method, path, body) {
  const res = await fetch(side.url + "/api" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  if (!res.ok) throw new Error(`${method} ${side.url}${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return json;
}
const comments = async (side, issueId) => {
  const r = await call(side, "GET", `/issues/${issueId}/comments`);
  return (Array.isArray(r) ? r : r?.items ?? r?.comments ?? []).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
};
const overview = (side, projectId) => call(side, "GET", `/companies/${side.companyId}/federation?projectId=${projectId}`);
async function until(check, ms = WAIT) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const value = await check();
    if (value) return value;
    await sleep(500);
  }
  return null;
}
const state = () => JSON.parse(fs.readFileSync(STATE, "utf8"));
const agentsOf = async (side) => call(side, "GET", `/companies/${side.companyId}/agents`);

let result = { scenario };
const t0 = Date.now();
const secs = (t) => (t === null || t === undefined ? null : Math.round((t - t0) / 100) / 10);

if (scenario === "setup") {
  await call(B, "PATCH", `/companies/${B.companyId}`, { name: "Agentur Berg" });
  const projectA = await call(A, "POST", `/companies/${A.companyId}/projects`, { name: `Webshop (${tag})` });
  const projectB = await call(B, "POST", `/companies/${B.companyId}/projects`, { name: `Shop Relaunch (${tag})` });
  const invite = await call(A, "POST", `/companies/${A.companyId}/projects/${projectA.id}/federation/invites`, { selfUrl: A.url });
  const linkB = await call(B, "POST", `/companies/${B.companyId}/projects/${projectB.id}/federation/redeem`, { code: invite.code, selfUrl: B.url });
  // B shares Paul (its default would be the CEO, Lena).
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${linkB.id}`, { sharedAgentIds: [B.agents.Paul.id] });
  const roster = await until(async () => {
    const o = await overview(A, projectA.id);
    return o.links[0]?.link.peerAgents.find((a) => a.name === "Paul") ? o : null;
  }, 30_000);
  const linkA = roster.links[0].link;
  const paul = linkA.peerAgents.find((a) => a.name === "Paul");
  const added = await call(A, "POST", `/companies/${A.companyId}/federation/links/${linkA.id}/colleagues`, { remoteAgentId: paul.id });
  const s = { projectA: projectA.id, projectB: projectB.id, linkA: linkA.id, linkB: linkB.id, paulOnA: added.agentId };
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2));
  result = { ...result, ...s, rosterSeconds: secs(Date.now()), linkA: { name: linkA.name, shortCode: linkA.shortCode, peerProject: linkA.peerProjectName }, linkBName: linkB.name, linkBShortCode: linkB.shortCode };
}

async function taskOnA(title, assignee, directive) {
  const s = state();
  return call(A, "POST", `/companies/${A.companyId}/issues`, {
    title: `${title} (${tag})`, projectId: s.projectA, status: "todo",
    assigneeAgentId: A.agents[assignee].id, description: `lab: ${JSON.stringify(directive)}`,
  });
}
async function conversationOnB(since) {
  const s = state();
  const list = await call(B, "GET", `/companies/${B.companyId}/issues?projectId=${s.projectB}`);
  const items = (Array.isArray(list) ? list : list.items ?? []).filter((i) => Date.parse(i.createdAt) >= since);
  return items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
}

if (scenario === "frage") {
  const paulReply = { Paul: [{ comment: "Ja, Rechnung 4711 von Kunde Berger ist am 3.12. eingegangen, 1.250 Euro. Beleg anbei.", attachment: { file: "bericht.pdf", contentType: "application/pdf" } }, { status: "done" }] };
  const task = await taskOnA("Partner Frage", "Lena", { Lena: [
    { comment: `Ist Rechnung 4711 von Kunde Berger bezahlt? Code: https://github.com/acme/shop/blob/main/src/invoice.ts#L42 und unser Ticket [LAB-1](/LAB/issues/LAB-1).`, forward: paulReply, mention: "AB · Paul", attachment: { file: "screenshot-dashboard.png", contentType: "image/png" } },
    { ifCommentFrom: "AB · Paul", then: [{ comment: "Danke. Ich trage die Zahlung ein.", messageKind: "result" }, { status: "done" }] },
  ] });
  const asked = await until(async () => (await comments(A, task.id)).find((c) => c.authorAgentId === A.agents.Lena.id) ?? null);
  const there = await until(() => conversationOnB(t0));
  const arrived = there ? await until(async () => (await comments(B, there.id))[0] ?? null) : null;
  const answered = there ? await until(async () => (await comments(B, there.id)).find((c) => c.authorAgentId === B.agents.Paul.id) ?? null) : null;
  const back = await until(async () => (await comments(A, task.id)).find((c) => c.authorAgentId === state().paulOnA) ?? null);
  const done = await until(async () => { const i = await call(A, "GET", `/issues/${task.id}`); return i.status === "done" ? i : null; });
  const attachmentsB = there ? await call(B, "GET", `/issues/${there.id}/attachments`).catch(() => []) : [];
  const attachmentsA = await call(A, "GET", `/issues/${task.id}/attachments`).catch(() => []);
  result = { ...result, taskA: task.identifier, issueB: there?.identifier ?? null, titleB: there?.title ?? null, assigneeB: there?.assigneeAgentId === B.agents.Paul.id ? "Paul" : there?.assigneeAgentId,
    seconds: { askedOnA: secs(asked && Date.parse(asked.createdAt)), arrivedOnB: secs(arrived && Date.parse(arrived.createdAt)), answerOnB: secs(answered && Date.parse(answered.createdAt)), answerOnA: secs(back && Date.parse(back.createdAt)), doneOnA: secs(done && Date.parse(done.completedAt ?? done.updatedAt)) },
    textOnB: arrived?.body ?? null, answerOnA: back?.body ?? null,
    filesOnB: (Array.isArray(attachmentsB) ? attachmentsB : []).map((a) => `${a.originalFilename} ${a.contentType} ${a.byteSize}`),
    filesOnA: (Array.isArray(attachmentsA) ? attachmentsA : []).map((a) => `${a.originalFilename} ${a.contentType} ${a.byteSize}`),
  };
}

if (scenario === "unshared") {
  const task = await taskOnA("Partner nicht freigegeben", "Sara", { Sara: [{ comment: "Hallo Paul, kurze Frage.", mention: "AB · Paul" }] });
  const note = await until(async () => (await comments(A, task.id)).find((c) => c.body.startsWith("Not delivered")) ?? null, 60_000);
  await sleep(5000);
  result = { ...result, note: note?.body ?? null, newOnB: Boolean(await conversationOnB(t0)) };
}

if (scenario === "pingpong") {
  const paulLoop = { Paul: [{ comment: "Bitte noch einmal pruefen.", repeat: true }] };
  const task = await taskOnA("Partner Pingpong", "Lena", { Lena: [{ comment: "Paul, schau bitte.", forward: paulLoop, mention: "AB · Paul" }, { comment: "Nochmal.", repeat: true }] });
  const paused = await until(async () => (await comments(A, task.id)).find((c) => c.body.startsWith("Partner conversation paused")) ?? null, WAIT);
  await sleep(15_000);
  const onA = await comments(A, task.id);
  const there = await conversationOnB(t0);
  const onB = there ? await comments(B, there.id) : [];
  result = { ...result, pausedAfter: secs(paused && Date.parse(paused.createdAt)), commentsOnA: onA.length, commentsOnB: onB.length, lastA: onA.at(-1)?.body?.slice(0, 80), lastB: onB.at(-1)?.body?.slice(0, 80) };
}

if (scenario === "pause") {
  const s = state();
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { status: "paused" });
  await sleep(3000);
  const task = await taskOnA("Partner pausiert", "Lena", { Lena: [{ comment: "Hallo Paul, bist du da?", mention: "AB · Paul" }] });
  const note = await until(async () => (await comments(A, task.id)).find((c) => c.authorAgentId === s.paulOnA) ?? null, 30_000);
  const o = await overview(A, s.projectA);
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { status: "active" });
  result = { ...result, noteOnA: note?.body ?? null, peerStatusOnA: o.links[0].link.peerStatus, pendingOnA: o.links[0].pending };
}

console.log(JSON.stringify(result));
