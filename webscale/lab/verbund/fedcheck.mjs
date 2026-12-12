#!/usr/bin/env node
// G3 lab experiments across lab A and lab B (bridge must run: verbund/bridge.mjs).
//   labrun webscale/lab/verbund/fedcheck.mjs frage|pingpong|unpaired|scope|text [--wait 120]
// frage     Lena on A asks "B · Paul"; Paul on B answers; Lena closes her task. Times each leg.
// pingpong  Lena and Paul mention each other on every wake across the servers; counts messages.
// unpaired  Sara on A (not paired) mentions "B · Paul"; nothing must reach B.
// scope     what the stand-in's task_bridge key on B can and cannot read or write.
// text      a comment with an image, a file link and a long text; what arrives on B.
// Prints one JSON line.

import fs from "node:fs";

const args = process.argv.slice(2);
const scenario = args[0];
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const WAIT = Number(opt("wait", 120)) * 1000;
const cfg = JSON.parse(fs.readFileSync("/home/lab/verbund.json", "utf8"));
const labA = JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8"));
const labB = JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8"));
const A = cfg.servers.A, B = cfg.servers.B;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(server, method, p, body, key) {
  const headers = { "content-type": "application/json" };
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await fetch(cfg.servers[server].url + "/api" + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, json };
}
const comments = async (server, issueId) => {
  const r = await call(server, "GET", `/issues/${issueId}/comments`);
  return (Array.isArray(r.json) ? r.json : r.json?.items ?? r.json?.comments ?? []).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
};
const bridgeLog = (since) => fs.existsSync("/home/lab/verbund-log.jsonl")
  ? fs.readFileSync("/home/lab/verbund-log.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((e) => e.t >= since) : [];
const tag = Math.random().toString(36).slice(2, 7);

async function taskOnA(title, assignee, directive) {
  return (await call("A", "POST", `/companies/${A.companyId}/issues`, {
    title: `${title} (${tag})`, projectId: A.projectId, status: "todo",
    assigneeAgentId: labA.agents[assignee].id, description: `lab: ${JSON.stringify(directive)}`,
  })).json;
}
const mirroredOnB = (since) => bridgeLog(since).find((e) => e.kind === "mirrored")?.to?.split(":")[1] ?? null;

const start = Date.now();
let result = { scenario };

if (scenario === "frage") {
  const task = await taskOnA("Verbund Frage", "Lena", { Lena: [
    { comment: "Ist Rechnung 4711 von Kunde Berger bezahlt?", mention: "B · Paul" },
    { ifCommentFrom: "B · Paul", then: [{ comment: "Danke. Ich trage die Zahlung ein.", messageKind: "result" }, { status: "done" }] },
  ] });
  let status = "todo";
  while (Date.now() - start < WAIT && status !== "done") { await sleep(1000); status = (await call("A", "GET", `/issues/${task.id}`)).json?.status; }
  const onA = await comments("A", task.id);
  const bId = mirroredOnB(start);
  const onB = bId ? await comments("B", bId) : [];
  const at = (list, pred) => { const c = list.find(pred); return c ? (Date.parse(c.createdAt) - start) / 1000 : null; };
  const standIn = A.stand_ins["B · Paul"].id;
  const doneAt = (await call("A", "GET", `/issues/${task.id}`)).json?.completedAt;
  result = { ...result, status,
    seconds: {
      questionOnA: at(onA, (c) => c.body.includes(`agent://${standIn}`)),
      arrivedOnB: at(onB, () => true),
      answerOnB: at(onB, (c) => c.authorAgentId === labB.agents.Paul.id),
      answerOnA: at(onA, (c) => c.authorAgentId === standIn),
      done: doneAt ? (Date.parse(doneAt) - start) / 1000 : null,
    },
    textOnB: onB[0]?.body?.split("\n")[0] ?? null,
    answerOnA: onA.find((c) => c.authorAgentId === standIn)?.body?.split("\n")[0] ?? null,
    bridge: bridgeLog(start).map((e) => e.kind),
  };
}

if (scenario === "pingpong") {
  const task = await taskOnA("Verbund Pingpong", "Lena", { Lena: [{ comment: "Paul, schau bitte noch einmal.", mention: "B · Paul", repeat: true }] });
  await sleep(WAIT);
  const onA = await comments("A", task.id);
  const bId = mirroredOnB(start);
  const onB = bId ? await comments("B", bId) : [];
  const events = bridgeLog(start);
  result = { ...result, waitedSeconds: WAIT / 1000,
    messagesOnA: onA.length, messagesOnB: onB.length,
    carried: events.filter((e) => e.kind === "delivered").length,
    stoppedByHops: events.filter((e) => e.kind === "stopped_hops").length,
    lastOnA: onA.at(-1)?.body?.split("\n")[0]?.slice(0, 140) ?? null,
    mentionLimitNotes: [...onA, ...onB].filter((c) => c.body.includes("[mention-wake]")).length,
  };
}

if (scenario === "unpaired") {
  const task = await taskOnA("Verbund ungepaart", "Sara", { Sara: [{ comment: "Paul, kannst du mir die Kundenliste schicken?", mention: "B · Paul" }] });
  await sleep(Math.min(WAIT, 40000));
  const events = bridgeLog(start);
  result = { ...result, task: task.identifier, refused: events.filter((e) => e.kind === "refused_unpaired").length,
    delivered: events.filter((e) => e.kind === "delivered").length };
}

if (scenario === "scope") {
  const key = B.stand_ins["A · Lena"].key;
  // A private task on B that has nothing to do with the Verbund.
  const outside = (await call("B", "POST", `/companies/${B.companyId}/issues`, {
    title: `Gehaltsliste Dezember (${tag})`, status: "backlog", description: "Nur intern.",
  })).json;
  const list = async (p) => { const r = await call("B", "GET", p, undefined, key); return { status: r.status, items: Array.isArray(r.json) ? r.json.length : null }; };
  const probes = {
    listCompanyIssues: await call("B", "GET", `/companies/${B.companyId}/issues`, undefined, key),
    readIssueOutsideProject: outside ? await call("B", "GET", `/issues/${outside.id}`, undefined, key) : { status: "no-issue" },
    readCommentsOutsideProject: outside ? await call("B", "GET", `/issues/${outside.id}/comments`, undefined, key) : { status: "no-issue" },
    commentOutsideProject: outside ? await call("B", "POST", `/issues/${outside.id}/comments`, { body: "probe" }, key) : { status: "no-issue" },
    listAgents: await list(`/companies/${B.companyId}/agents`),
    listProjects: await list(`/companies/${B.companyId}/projects`),
    homeKeyReadsOutside: await call("B", "GET", `/issues/${outside.id}`, undefined, B.stand_ins["A · Lena"].homeKey),
    homeKeyListsIssues: await list.call(null, `/companies/${B.companyId}/issues`).then(() => call("B", "GET", `/companies/${B.companyId}/issues`, undefined, B.stand_ins["A · Lena"].homeKey)),
    readCompany: await call("B", "GET", `/companies/${B.companyId}`, undefined, key),
    createIssueInVerbund: await call("B", "POST", `/companies/${B.companyId}/issues`, { title: `scope probe ${tag}`, projectId: B.projectId }, key),
    createIssueElsewhere: await call("B", "POST", `/companies/${B.companyId}/issues`, { title: `scope probe ${tag}` }, key),
    listSecrets: await call("B", "GET", `/companies/${B.companyId}/secrets`, undefined, key),
  };
  result = { ...result, probes: Object.fromEntries(Object.entries(probes).map(([k, v]) => [k, v.items != null ? `${v.status} (${v.items})` : v.status])) };
}

if (scenario === "text") {
  const long = "x".repeat(6000);
  const task = await taskOnA("Verbund Text", "Lena", { Lena: [{ comment:
    `Hier das Bild ![post](/api/attachments/123/content) und die Datei [bericht.pdf](/api/attachments/456/content). Sonst nur Text. ${long}`,
    mention: "B · Paul" }] });
  await sleep(Math.min(WAIT, 40000));
  const bId = mirroredOnB(start);
  const onB = bId ? await comments("B", bId) : [];
  const body = onB[0]?.body ?? "";
  result = { ...result, task: task.identifier, arrived: Boolean(body), length: body.length,
    hasImage: body.includes("!["), hasAttachmentLink: body.includes("/api/attachments"), start: body.slice(0, 160) };
}

console.log(JSON.stringify(result));
