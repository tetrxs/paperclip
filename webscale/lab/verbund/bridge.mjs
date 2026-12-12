#!/usr/bin/env node
// G3 lab bridge: carries messages, and only messages, between lab A and lab B.
//   labrun webscale/lab/verbund/bridge.mjs [--max-hops 6] [--port 3499] [--directive-file f.json]
// A stand-in agent ("B · Paul" on A) is woken by a mention; Paperclip's http adapter posts the
// wake here. The bridge reads the mentioning comment, keeps the plain text, and posts it on the
// other server as the author's stand-in ("A · Lena" on B), mentioning the real agent, in a
// mirrored task inside that server's Verbund project. Answers come back the same way.
// Rules: only paired agents speak; text only (links to files and attachments dropped, 4000
// characters); a hop counter travels with every message and stops a conversation without a
// person after --max-hops (0 = off); a human comment resets it.
// Every step is logged with a timestamp to /home/lab/verbund-log.jsonl.

import fs from "node:fs";
import http from "node:http";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const cfg = JSON.parse(fs.readFileSync("/home/lab/verbund.json", "utf8"));
const PORT = Number(opt("port", 3499));
const MAX_HOPS = Number(opt("max-hops", 6));
const directives = opt("directive-file", null) ? JSON.parse(fs.readFileSync(opt("directive-file"), "utf8")) : {};
const LOG = "/home/lab/verbund-log.jsonl";
const MARKER = /<!-- verbund hop=(\d+) -->/;
const MENTION = /\[@[^\]]*\]\(agent:\/\/[0-9a-f-]{36}[^)]*\)\s*/gi;
const mirror = new Map(); // "A:<issueId>" -> { server: "B", issueId }
const seen = new Set(); // comment ids already carried

const log = (event) => fs.appendFileSync(LOG, JSON.stringify({ at: new Date().toISOString(), t: Date.now(), ...event }) + "\n");

async function call(server, method, p, body, key) {
  const headers = { "content-type": "application/json" };
  if (key) headers.authorization = `Bearer ${key}`;
  const res = await fetch(cfg.servers[server].url + "/api" + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null; try { json = text ? JSON.parse(text) : null; } catch {}
  return { status: res.status, json, text };
}

/** Plain text only: no mentions of local agents, no file or attachment links, bounded length. */
export function cleanText(body) {
  return body
    .replace(MARKER, "")
    .replace(MENTION, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]*)\]\((?:\/api\/|attachment:|document:)[^)]*\)/g, "$1")
    .trim()
    .slice(0, 4000);
}

async function carry(fromServer, standInId, payload) {
  const from = cfg.servers[fromServer];
  const standIn = Object.entries(from.stand_ins).find(([, s]) => s.id === standInId);
  if (!standIn) return log({ kind: "unknown_stand_in", fromServer, standInId });
  const [standInName, target] = standIn;
  const text = JSON.stringify(payload);
  const issueId = /\[mention\] issue=([0-9a-f-]{36})/.exec(text)?.[1] ?? payload?.context?.issueId ?? payload?.context?.taskId;
  if (!issueId) return log({ kind: "no_issue", fromServer, keys: Object.keys(payload?.context ?? {}) });

  const list = await call(fromServer, "GET", `/issues/${issueId}/comments`);
  const comments = (Array.isArray(list.json) ? list.json : list.json?.items ?? list.json?.comments ?? [])
    .filter((c) => c.body?.includes(`agent://${standInId}`) && !seen.has(c.id))
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  for (const comment of comments) {
    seen.add(comment.id);
    const toServer = target.remote.server;
    const to = cfg.servers[toServer];
    const human = !comment.authorAgentId;
    const hop = human ? 0 : Number(MARKER.exec(comment.body)?.[1] ?? 0) + 1;
    log({ kind: "received", fromServer, issueId, commentId: comment.id, author: comment.authorAgentId ?? "human", to: standInName, hop });

    // Who speaks on the other side: the author's stand-in. Unpaired agents are not carried.
    const authorStandIn = Object.entries(to.stand_ins).find(([, s]) => s.remote.server === fromServer && s.remote.agentId === comment.authorAgentId);
    if (!human && !authorStandIn) {
      log({ kind: "refused_unpaired", fromServer, author: comment.authorAgentId });
      continue;
    }
    if (MAX_HOPS > 0 && hop > MAX_HOPS) {
      log({ kind: "stopped_hops", fromServer, issueId, hop });
      await call(fromServer, "POST", `/issues/${issueId}/comments`, {
        body: `Verbund pausiert: ${MAX_HOPS} Wechsel zwischen Agenten ohne einen Menschen. Ein Kommentar von einem Menschen setzt das Gespräch fort.`,
      }, from.stand_ins[standInName].key);
      continue;
    }

    const key = `${fromServer}:${issueId}`;
    let mirrored = mirror.get(key);
    if (!mirrored) {
      const issue = (await call(fromServer, "GET", `/issues/${issueId}`)).json;
      const speakerKey = authorStandIn ? authorStandIn[1].key : Object.values(to.stand_ins)[0]?.key;
      const created = await call(toServer, "POST", `/companies/${to.companyId}/issues`, {
        title: `${fromServer} · ${issue?.identifier ?? ""}: ${issue?.title ?? "Gespräch"}`.slice(0, 200),
        description: [`Gespräch mit Server ${fromServer}. Nur Nachrichten, keine Dateien.`, directives[toServer] ? `\nlab: ${JSON.stringify(directives[toServer])}` : ""].join(""),
        projectId: to.projectId,
        status: "todo",
      }, speakerKey);
      if (created.status >= 300) { log({ kind: "mirror_failed", toServer, status: created.status, error: created.text.slice(0, 300) }); continue; }
      mirrored = { server: toServer, issueId: created.json.id };
      mirror.set(key, mirrored);
      mirror.set(`${toServer}:${created.json.id}`, { server: fromServer, issueId });
      log({ kind: "mirrored", from: key, to: `${toServer}:${created.json.id}` });
    }
    const speaker = authorStandIn?.[1];
    const body = `[@${target.remote.name}](agent://${target.remote.agentId}) ${cleanText(comment.body)}\n\n<!-- verbund hop=${hop} -->`;
    const posted = await call(toServer, "POST", `/issues/${mirrored.issueId}/comments`, { body }, speaker?.key);
    log({ kind: posted.status < 300 ? "delivered" : "deliver_failed", toServer, issueId: mirrored.issueId, status: posted.status, hop, error: posted.status < 300 ? undefined : posted.text.slice(0, 300) });
  }
}

http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    const match = /^\/wake\/(A|B)$/.exec(req.url ?? "");
    res.writeHead(match ? 202 : 404, { "content-type": "application/json" }).end("{}");
    if (!match) return;
    let payload = {}; try { payload = JSON.parse(raw); } catch {}
    log({ kind: "wake", server: match[1], agentId: payload.agentId, runId: payload.runId });
    carry(match[1], payload.agentId, payload).catch((error) => log({ kind: "error", message: String(error?.stack ?? error).slice(0, 400) }));
  });
}).listen(PORT, "127.0.0.1", () => log({ kind: "listening", port: PORT, maxHops: MAX_HOPS }));
