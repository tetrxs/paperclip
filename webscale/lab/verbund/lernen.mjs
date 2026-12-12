#!/usr/bin/env node
// Experiment: chief and developer shared on both sides. Emil on A works on
// plan 1 (pay by invoice), Emil on B on plan 2 (PayPal), at the same time.
// Each tells the other a learning by mentioning him; each answers once.
// Measures: do learnings reach the right agent, how fast, what stays home,
// and whether the chiefs are left alone.
//   labrun webscale/lab/verbund/lernen.mjs     (state: G3_STATE, default /home/lab/g3fw.json)
import fs from "node:fs";
const s = JSON.parse(fs.readFileSync(process.env.G3_STATE ?? "/home/lab/g3fw.json", "utf8"));
const A = { url: "http://127.0.0.1:3199", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8")) };
const B = { url: "http://127.0.0.1:3399", ...JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8")) };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Math.random().toString(36).slice(2, 6);
async function call(side, method, path, body) {
  const res = await fetch(side.url + "/api" + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}
async function until(check, ms = 150_000) {
  const start = Date.now();
  while (Date.now() - start < ms) { const v = await check(); if (v) return v; await sleep(500); }
  return null;
}
const comments = async (side, id) => { const r = await call(side, "GET", `/issues/${id}/comments`); return (Array.isArray(r) ? r : r?.items ?? r?.comments ?? []).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)); };
const entry = async (side, projectId, linkId) => (await call(side, "GET", `/companies/${side.companyId}/federation?projectId=${projectId}`)).links.find((e) => e.link.id === linkId);
const issuesSince = async (side, projectId, since) => {
  const list = await call(side, "GET", `/companies/${side.companyId}/issues?projectId=${projectId}`);
  return (Array.isArray(list) ? list : list.items ?? []).filter((i) => Date.parse(i.createdAt) >= since);
};

// Setup: B shares Paul and Emil; both sides take the other's Emil into the team.
const linkB = (await entry(B, s.projectB, s.linkB)).link;
await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { sharedAgentIds: [...new Set([...linkB.sharedAgentIds, B.agents.Paul.id, B.agents.Emil.id])] });
const colleague = async (side, projectId, linkId, name) => {
  const e = await until(async () => { const x = await entry(side, projectId, linkId); return x.link.peerAgents.some((p) => p.name === name) ? x : null; }, 30_000);
  const remote = e.link.peerAgents.find((p) => p.name === name);
  const have = e.colleagues.find((c) => c.remoteAgentId === remote.id);
  if (have) return have.name;
  await call(side, "POST", `/companies/${side.companyId}/federation/links/${linkId}/colleagues`, { remoteAgentId: remote.id });
  return (await entry(side, projectId, linkId)).colleagues.find((c) => c.remoteAgentId === remote.id).name;
};
const emilBOnA = await colleague(A, s.projectA, s.linkA, "Emil");
const emilAOnB = await colleague(B, s.projectB, s.linkB, "Emil");
const before = { a: await entry(A, s.projectA, s.linkA), b: await entry(B, s.projectB, s.linkB) };

const t0 = Date.now();
const secs = (c, from = t0) => (c ? Math.round((Date.parse(c.createdAt) - (typeof from === "number" ? from : Date.parse(from.createdAt))) / 100) / 10 : null);
const L1 = "Learning aus Plan 1: Steuer pro Position runden, nicht auf die Summe, sonst fehlt 1 Cent.";
const L2 = "Learning aus Plan 2: Zahlungsanbieter melden sich doppelt, Bestellungen nach Zahlungs-ID entprellen.";
const planA = await call(A, "POST", `/companies/${A.companyId}/issues`, {
  title: `Plan 1: Kauf auf Rechnung (${tag})`, projectId: s.projectA, status: "todo", assigneeAgentId: A.agents.Emil.id,
  description: `lab: ${JSON.stringify({ Emil: [
    { comment: "Notiz: Rechnungsnummern-Generator steht, Tests gruen." },
    { comment: L1, mention: emilBOnA, forward: { Emil: [{ comment: "Danke, uebernehme ich in Plan 2." }, { status: "done" }] } },
    { ifCommentFrom: emilBOnA, then: [{ status: "done" }] },
  ] })}`,
});
const planB = await call(B, "POST", `/companies/${B.companyId}/issues`, {
  title: `Plan 2: PayPal (${tag})`, projectId: s.projectB, status: "todo", assigneeAgentId: B.agents.Emil.id,
  description: `lab: ${JSON.stringify({ Emil: [
    { comment: "Notiz: Sandbox-Konto eingerichtet." },
    { comment: L2, mention: emilAOnB, forward: { Emil: [{ comment: "Guter Punkt, entprelle ich in Plan 1 auch." }, { status: "done" }] } },
    { ifCommentFrom: emilAOnB, then: [{ status: "done" }] },
  ] })}`,
});

// Learning 1 arrives on B in a conversation for Emil; learning 2 on A.
const convOn = async (side, projectId, mine) => until(async () => (await issuesSince(side, projectId, t0)).find((i) => i.id !== mine && i.originKind === "federation") ?? null);
const convB = await convOn(B, s.projectB, planB.id);
const convA = await convOn(A, s.projectA, planA.id);
const firstIn = async (side, id) => until(async () => (await comments(side, id))[0] ?? null);
const l1OnB = convB && await firstIn(B, convB.id);
const l2OnA = convA && await firstIn(A, convA.id);
const sent1 = (await comments(A, planA.id)).find((c) => c.body.includes("pro Position runden"));
const sent2 = (await comments(B, planB.id)).find((c) => c.body.includes("nach Zahlungs-ID"));
const thanksOnA = await until(async () => (await comments(A, planA.id)).find((c) => c.body.includes("uebernehme ich in Plan 2") && !c.body.includes("Learning")) ?? null);
const thanksOnB = await until(async () => (await comments(B, planB.id)).find((c) => c.body.includes("entprelle ich in Plan 1") && !c.body.includes("Learning")) ?? null);
// G3 L1: the learning also shows up as a note in the plan the other Emil is working on.
const noteIn = async (side, id, text) => until(async () => (await comments(side, id)).find((c) => c.body.includes(text) && c.body.includes("wrote to you")) ?? null, 30_000);
const l1NoteInPlanB = await noteIn(B, planB.id, "pro Position runden");
const l2NoteInPlanA = await noteIn(A, planA.id, "nach Zahlungs-ID");
await sleep(8000);
const after = { a: await entry(A, s.projectA, s.linkA), b: await entry(B, s.projectB, s.linkB) };
const allB = convB ? await comments(B, convB.id) : [];
const allA = convA ? await comments(A, convA.id) : [];
const newA = await issuesSince(A, s.projectA, t0);
const newB = await issuesSince(B, s.projectB, t0);
const chiefs = {
  lenaA: newA.filter((i) => i.assigneeAgentId === A.agents.Lena.id).length,
  paulB: newB.filter((i) => i.assigneeAgentId === B.agents.Paul.id).length,
};
if (process.env.LERNEN_DEBUG) console.error({ t0: new Date(t0).toISOString(), sent1: sent1?.createdAt, l1OnB: l1OnB?.createdAt, thanksOnA: thanksOnA?.createdAt, sent2: sent2?.createdAt, l2OnA: l2OnA?.createdAt, thanksOnB: thanksOnB?.createdAt });
console.log(JSON.stringify({
  experiment: "lernen", planA: planA.identifier, planB: planB.identifier, convOnA: convA?.identifier ?? null, convOnB: convB?.identifier ?? null,
  colleagues: { emilBOnA, emilAOnB },
  routedTo: { convOnB: convB?.assigneeAgentId === B.agents.Emil.id ? "Emil (B)" : convB?.assigneeAgentId, convOnA: convA?.assigneeAgentId === A.agents.Emil.id ? "Emil (A)" : convA?.assigneeAgentId },
  // Hop: from the learning written at home to its copy at the partner. Reply: from that copy to the answer back home.
  seconds: { learning1Hop: secs(l1OnB, sent1), learning2Hop: secs(l2OnA, sent2), reply1BackOnA: secs(thanksOnA, l1OnB), reply2BackOnB: secs(thanksOnB, l2OnA), bothDoneAfter: secs([thanksOnA, thanksOnB].sort((a, b) => Date.parse(b?.createdAt ?? 0) - Date.parse(a?.createdAt ?? 0))[0]) },
  learning1Arrived: Boolean(l1OnB?.body.includes("pro Position runden")), learning2Arrived: Boolean(l2OnA?.body.includes("nach Zahlungs-ID")),
  noteInRunningPlan: { learning1InPlan2: Boolean(l1NoteInPlanB), learning2InPlan1: Boolean(l2NoteInPlanA), seconds1: secs(l1NoteInPlanB, sent1), seconds2: secs(l2NoteInPlanA, sent2) },
  notesStayedHome: !allB.some((c) => c.body.includes("Rechnungsnummern")) && !allA.some((c) => c.body.includes("Sandbox")),
  messages: { sentByA: after.a.sent24h - before.a.sent24h, sentByB: after.b.sent24h - before.b.sent24h },
  newIssues: { onA: newA.length, onB: newB.length }, chiefsDisturbed: chiefs,
  conversationOnB: allB.map((c) => c.body.slice(0, 70)), conversationOnA: allA.map((c) => c.body.slice(0, 70)),
}));
