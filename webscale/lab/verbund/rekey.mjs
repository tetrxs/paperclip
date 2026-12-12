#!/usr/bin/env node
// Works around a Paperclip limit found in the G3 lab: a task_bridge key bounded by
// projectId cannot create issues in that project (POST /issues checks project:read,
// which task_bridge keys are denied). So each side gets a root issue in its Verbund
// project, and the stand-in keys are bounded by that parent issue instead.
//   labrun webscale/lab/verbund/rekey.mjs
import fs from "node:fs";

const FILE = "/home/lab/verbund.json";
const cfg = JSON.parse(fs.readFileSync(FILE, "utf8"));
const call = async (server, method, p, body) => {
  const res = await fetch(cfg.servers[server].url + "/api" + p, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (res.status >= 300) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
};

for (const [name, server] of Object.entries(cfg.servers)) {
  const other = name === "A" ? "B" : "A";
  if (!server.rootIssueId) {
    const root = await call(name, "POST", `/companies/${server.companyId}/issues`, {
      title: `Verbund mit ${other}`, projectId: server.projectId, status: "backlog",
      description: `Gespräche mit Server ${other} liegen unter dieser Aufgabe. Nur Nachrichten, keine Dateien.`,
    });
    server.rootIssueId = root.id;
  }
  for (const standIn of Object.values(server.stand_ins)) {
    const created = await call(name, "POST", `/agents/${standIn.id}/keys`, {
      name: "verbund-parent", scope: { kind: "task_bridge", parentIssueId: server.rootIssueId },
    });
    standIn.key = created.token ?? created.key ?? created.plaintext ?? created.apiKey;
    // Replies go back into the issue where a local agent mentioned the stand-in. No key scope
    // allows "comment where mentioned" only, so the lab uses a standard key for that (gap for G3).
    if (!standIn.homeKey) {
      const home = await call(name, "POST", `/agents/${standIn.id}/keys`, { name: "verbund-home" });
      standIn.homeKey = home.token ?? home.key ?? home.plaintext ?? home.apiKey;
    }
  }
}
fs.writeFileSync(FILE, JSON.stringify(cfg, null, 2));
console.log(JSON.stringify(Object.fromEntries(Object.entries(cfg.servers).map(([n, s]) => [n, { rootIssueId: s.rootIssueId, keys: Object.values(s.stand_ins).map((x) => Boolean(x.key)) }]))));
