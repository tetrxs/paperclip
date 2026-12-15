#!/usr/bin/env node
// G3 product run across lab A (3199) and lab B (3399), with the built-in
// federation (no bridge). Run as the lab user:
//   labrun webscale/lab/verbund/g3run.mjs setup      pair a project on A with one on B
//   labrun webscale/lab/verbund/g3run.mjs frage      Lena on A asks "AB · Paul" with a file; Paul answers
//   labrun webscale/lab/verbund/g3run.mjs chat       a person on A chats with "AB · Paul" in the agent chat
//   labrun webscale/lab/verbund/g3run.mjs unshared   Sara on A (not shared) asks; nothing travels
//   labrun webscale/lab/verbund/g3run.mjs pingpong   Lena and Paul answer each other until the hop limit
//   labrun webscale/lab/verbund/g3run.mjs pause      B pauses: A's message is not delivered and A says so; after resume a new one arrives
//   labrun webscale/lab/verbund/g3run.mjs ausfall    G3_DOWN takes a side or the relay away, Lena asks, G3_UP brings it back
// State: /home/lab/g3.json (G3_STATE overrides). Prints one JSON line per scenario.
// B behind a firewall: G3_FIREWALL=noaddress (B joins without an address) or
// G3_FIREWALL=deadport (B names an address where nobody answers; A's probe fails).
// Both behind a firewall: G3_FIREWALL=both (A only through a relay mailbox, B fetches).
// No choice at all: G3_FIREWALL=auto (see netzlagen.sh, which sets each server's own address).
// Either way A never reaches B, and B fetches its messages.

import fs from "node:fs";
import { execSync } from "node:child_process";

const STATE = process.env.G3_STATE ?? "/home/lab/g3.json";
const FIREWALL = process.env.G3_FIREWALL ?? "";
// G3_FIREWALL=both: start a relay first, for example
// `npx tsx server/scripts/federation-relay.ts --port 3499`.
const RELAY = process.env.G3_RELAY ?? "http://127.0.0.1:3499";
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
// Mirrors ui/src/lib/federation-status.ts: what the link says to a person right now.
function linkSentence(link, now = Date.now()) {
  if (link.status !== "active") return `${link.status}`;
  if (link.peerStatus === "paused") return "paused by them";
  const last = link.lastContactAt ? Date.parse(link.lastContactAt) : null;
  if (link.lastError && (last === null || now - last > 120_000)) return `problem: ${link.lastError}`;
  if (link.lastError) return `retrying: ${link.lastError}`;
  if (link.reachability === "peer_pulls" && last !== null && now - last > 120_000) return "problem: they have not fetched their messages";
  if (/\/relay\/v1\/to\//.test(`${link.selfUrl ?? ""} ${link.peerUrl ?? ""}`)) return "ok: through the relay";
  return `ok: ${link.reachability}`;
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
  // both: neither side can be reached; A gets its requests through a mailbox at the relay, B fetches.
  // auto: nobody chooses anything; Paperclip takes its known address and its relay (V3).
  const invite = await call(A, "POST", `/companies/${A.companyId}/projects/${projectA.id}/federation/invites`,
    FIREWALL === "auto" ? {} : FIREWALL === "both" ? { relayUrl: RELAY } : { selfUrl: A.url });
  const selfUrlB = FIREWALL === "auto" ? undefined : FIREWALL === "noaddress" || FIREWALL === "both" ? "" : FIREWALL === "deadport" ? "http://127.0.0.1:3398" : B.url;
  const paired = Date.now();
  const linkB = await call(B, "POST", `/companies/${B.companyId}/projects/${projectB.id}/federation/redeem`, { code: invite.code, selfUrl: selfUrlB });
  result.pairSeconds = Math.round((Date.now() - paired) / 100) / 10;
  // B shares Paul (its default would be the CEO, Lena).
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${linkB.id}`, { sharedAgentIds: [B.agents.Paul.id] });
  const roster = await until(async () => {
    const o = await overview(A, projectA.id);
    return o.links[0]?.link.peerAgents.find((a) => a.name === "Paul") ? o : null;
  }, 30_000);
  const linkA = roster.links[0].link;
  const paul = linkA.peerAgents.find((a) => a.name === "Paul");
  const added = await call(A, "POST", `/companies/${A.companyId}/federation/links/${linkA.id}/colleagues`, { remoteAgentId: paul.id });
  const s = { projectA: projectA.id, projectB: projectB.id, linkA: linkA.id, linkB: linkB.id, paulOnA: added.agentId, paulName: `${linkA.shortCode} · Paul` };
  fs.writeFileSync(STATE, JSON.stringify(s, null, 2));
  result = { ...result, ...s, rosterSeconds: secs(Date.now()), linkA: { name: linkA.name, shortCode: linkA.shortCode, peerProject: linkA.peerProjectName, peerUrl: linkA.peerUrl, reachability: linkA.reachability }, linkBName: linkB.name, linkBShortCode: linkB.shortCode, linkBReachability: linkB.reachability };
}

const PAUL = () => { try { return state().paulName ?? "AB · Paul"; } catch { return "AB · Paul"; } };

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
    { comment: `Ist Rechnung 4711 von Kunde Berger bezahlt? Code: https://github.com/acme/shop/blob/main/src/invoice.ts#L42 und unser Ticket [LAB-1](/LAB/issues/LAB-1).`, forward: paulReply, mention: PAUL(), attachment: { file: "screenshot-dashboard.png", contentType: "image/png" } },
    { ifCommentFrom: PAUL(), then: [{ comment: "Danke. Ich trage die Zahlung ein.", messageKind: "result" }, { status: "done" }] },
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

if (scenario === "chat") {
  // A person on A opens the agent chat with the partner's stand-in and writes one message.
  // The chat is one per person and agent, so a second run continues the same conversation.
  const s = state();
  const chat = await call(A, "POST", `/companies/${A.companyId}/chats/${s.paulOnA}`, {});
  const paulReply = { Paul: [{ comment: `Hallo, hier Paul (${tag}). Die Rechnung ist bezahlt.`, repeat: true }, { status: "done" }] };
  const sent = await call(A, "POST", `/issues/${chat.id}/comments`, { body: `Hallo Paul, ist Rechnung 4711 bezahlt? (${tag})\n\nlab: ${JSON.stringify(paulReply)}`, clientRequestId: `chat-${tag}` });
  const since = Date.parse(sent.createdAt);
  const findOnB = async () => {
    const list = await call(B, "GET", `/companies/${B.companyId}/issues?projectId=${s.projectB}`);
    for (const issue of (Array.isArray(list) ? list : list.items ?? [])) {
      const hit = (await comments(B, issue.id)).find((c) => c.body.includes(`(${tag})`) && c.authorAgentId !== B.agents.Paul.id);
      if (hit) return { issue, hit };
    }
    return null;
  };
  const there = await until(findOnB, 60_000);
  const answered = there ? await until(async () => (await comments(B, there.issue.id)).find((c) => c.authorAgentId === B.agents.Paul.id && c.body.includes(`(${tag})`)) ?? null, 90_000) : null;
  const back = await until(async () => (await comments(A, chat.id)).find((c) => c.authorAgentId === s.paulOnA && c.body.includes(`(${tag})`)) ?? null, answered ? 60_000 : 5_000);
  const notes = (await comments(A, chat.id)).filter((c) => Date.parse(c.createdAt) >= since && c.body.startsWith("Not delivered")).map((c) => c.body);
  const chatNow = await call(A, "GET", `/issues/${chat.id}`);
  result = { ...result, chatA: chat.identifier ?? chat.id, sentAt: secs(since), issueB: there?.issue.identifier ?? null, issueBStatusBefore: there?.issue.status ?? null,
    seconds: { arrivedOnB: secs(there && Date.parse(there.hit.createdAt)), answerOnB: secs(answered && Date.parse(answered.createdAt)), answerInChatOnA: secs(back && Date.parse(back.createdAt)) },
    answerInChat: back?.body ?? null, notes, chatState: chatNow.conversationState };
}

if (scenario === "unshared") {
  const task = await taskOnA("Partner nicht freigegeben", "Sara", { Sara: [{ comment: "Hallo Paul, kurze Frage.", mention: PAUL() }] });
  const note = await until(async () => (await comments(A, task.id)).find((c) => c.body.startsWith("Not delivered")) ?? null, 60_000);
  await sleep(5000);
  result = { ...result, note: note?.body ?? null, newOnB: Boolean(await conversationOnB(t0)) };
}

if (scenario === "pingpong") {
  const paulLoop = { Paul: [{ comment: "Bitte noch einmal pruefen.", repeat: true }] };
  const task = await taskOnA("Partner Pingpong", "Lena", { Lena: [{ comment: "Paul, schau bitte.", forward: paulLoop, mention: PAUL() }, { comment: "Nochmal.", repeat: true }] });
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
  const task = await taskOnA("Partner pausiert", "Lena", { Lena: [{ comment: "Hallo Paul, bist du da?", mention: PAUL() }] });
  const note = await until(async () => (await comments(A, task.id)).find((c) => c.authorAgentId === s.paulOnA) ?? null, 30_000);
  const o = await overview(A, s.projectA);
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { status: "active" });
  // A pause stops the link: the message written meanwhile is not delivered. After the
  // resume (A learns it with the next contact) a new message goes through again.
  const sentenceOnA = linkSentence(o.links[0].link);
  await until(async () => ((await overview(A, s.projectA)).links[0].link.peerStatus === null ? true : null), 60_000);
  const resumed = Date.now();
  const lost = await conversationOnB(t0);
  await taskOnA("Partner wieder da", "Lena", { Lena: [{ comment: "Hallo Paul, jetzt wieder da?", mention: PAUL() }] });
  const there = await until(() => conversationOnB(resumed), 90_000);
  result = { ...result, noteOnA: note?.body ?? null, sentenceOnA, peerStatusOnA: o.links[0].link.peerStatus, pendingOnA: o.links[0].pending,
    deliveredWhilePaused: Boolean(lost), afterResumeArrivedOnB: there ? Math.round((Date.parse(there.createdAt) - resumed) / 100) / 10 : null };
}

if (scenario === "ausfall") {
  // One side or the relay goes away (G3_DOWN), Lena asks meanwhile, after G3_OUTAGE_S
  // seconds both sides' link sentence is read as the UI would say it, then G3_UP brings
  // it back. Did the question arrive, the answer come back, and was there a hint?
  const s = state();
  const sh = (cmd) => cmd && execSync(cmd, { stdio: ["ignore", "ignore", "inherit"], shell: "/bin/bash", timeout: 120_000 });
  const outageMs = Number(process.env.G3_OUTAGE_S ?? 150) * 1000;
  sh(process.env.G3_DOWN);
  const down = Date.now();
  const paulReply = { Paul: [{ comment: "Ja, angekommen.", repeat: true }, { status: "done" }] };
  const task = await taskOnA("Partner Ausfall", "Lena", { Lena: [
    { comment: "Paul, kommt das trotz Ausfall an?", forward: paulReply, mention: PAUL() },
    { ifCommentFrom: PAUL(), then: [{ comment: "Danke.", messageKind: "result" }, { status: "done" }] },
  ] });
  await sleep(Math.max(0, outageMs - (Date.now() - down)));
  const seen = {};
  for (const [name, side, project] of [["a", A, s.projectA], ["b", B, s.projectB]]) {
    try {
      const l = (await overview(side, project)).links[0];
      seen[name] = { sentence: linkSentence(l.link), pending: l.pending };
    } catch (err) {
      seen[name] = { down: String(err.message ?? err).slice(0, 80) };
    }
  }
  const up = Date.now();
  sh(process.env.G3_UP);
  const there = await until(() => conversationOnB(down), 180_000);
  const answered = there ? await until(async () => (await comments(B, there.id)).find((c) => c.authorAgentId === B.agents.Paul.id) ?? null, 90_000) : null;
  const back = await until(async () => (await comments(A, task.id)).find((c) => c.authorAgentId === s.paulOnA) ?? null, 90_000);
  const afterUp = (t) => (t ? Math.round((t - up) / 100) / 10 : null);
  result = { ...result, taskA: task.identifier, outageSeconds: Math.round((up - down) / 1000), duringOutage: seen,
    seconds: { arrivedOnBAfterUp: afterUp(there && Date.parse(there.createdAt)), answerOnB: afterUp(answered && Date.parse(answered.createdAt)), answerOnAAfterUp: afterUp(back && Date.parse(back.createdAt)) } };
}

if (scenario === "switch") {
  // B becomes reachable: A probes B's address and sends directly; then B goes back to fetching.
  const s = state();
  const view = async () => {
    const a = (await overview(A, s.projectA)).links[0].link;
    const b = (await overview(B, s.projectB)).links[0].link;
    return { a: a.reachability, b: b.reachability, peerUrlOnA: a.peerUrl };
  };
  const before = await view();
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { reachability: "push", selfUrl: B.url });
  const direct = await until(async () => { const v = await view(); return v.a === "push" ? v : null; }, 30_000);
  const directMsgs = Date.now();
  const task = await taskOnA("Partner direkt", "Lena", { Lena: [{ comment: "Direkt zugestellt?", mention: PAUL() }] });
  const there = await until(() => conversationOnB(directMsgs), 60_000);
  await call(B, "PATCH", `/companies/${B.companyId}/federation/links/${s.linkB}`, { reachability: "self_pulls" });
  const fetching = await until(async () => { const v = await view(); return v.a === "peer_pulls" ? v : null; }, 60_000);
  result = { ...result, before, direct, arrivedDirect: Boolean(there), taskA: task.identifier, fetchingAgain: fetching };
}

if (scenario === "status") {
  const s = state();
  const a = (await overview(A, s.projectA)).links[0];
  const b = (await overview(B, s.projectB)).links[0];
  result = { ...result, a: { reachability: a.link.reachability, peerUrl: a.link.peerUrl, pending: a.pending, lastError: a.link.lastError, lastContact: a.link.lastContactAt }, b: { reachability: b.link.reachability, selfUrl: b.link.selfUrl, pending: b.pending, lastError: b.link.lastError, lastContact: b.link.lastContactAt } };
}

console.log(JSON.stringify(result));
