#!/usr/bin/env node
// G3 lab: connects lab A (3199) and lab B (3399) for one project each.
//   labrun webscale/lab/verbund/setup.mjs [--pairs "A:Lena,B:Paul"]
// For every remote agent that may speak, the other server gets a stand-in agent
// named "<server> · <name>" with the http adapter pointing at the bridge, and a
// task_bridge key bounded to that server's Verbund project. Nothing else is shared.
// Writes /home/lab/verbund.json (keys stay in the lab user's home, never in the repo).

import fs from "node:fs";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const BRIDGE = opt("bridge", "http://127.0.0.1:3499");
const SERVERS = {
  A: JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab/lab.json", "utf8")),
  B: JSON.parse(fs.readFileSync("/home/lab/.paperclip-lab-b/lab.json", "utf8")),
};
// Who may speak across: server:name of the real agent.
const speakers = opt("pairs", "A:Lena,B:Paul").split(",").map((s) => s.split(":"));

async function api(server, method, p, body) {
  const res = await fetch(SERVERS[server].url + "/api" + p, {
    method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${server} ${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const out = { bridge: BRIDGE, servers: {} };
for (const [key, lab] of Object.entries(SERVERS)) {
  const other = key === "A" ? "B" : "A";
  const projects = await api(key, "GET", `/companies/${lab.companyId}/projects`);
  const name = `Verbund mit ${other}`;
  const project = projects.find((p) => p.name === name)
    ?? await api(key, "POST", `/companies/${lab.companyId}/projects`, { name, description: `Gespräche mit Agenten von Server ${other}. Nur Nachrichten.` });
  out.servers[key] = { url: lab.url, companyId: lab.companyId, prefix: lab.issuePrefix, projectId: project.id, stand_ins: {} };
}

for (const [home, realName] of speakers) {
  const there = home === "A" ? "B" : "A";
  const realId = SERVERS[home].agents[realName].id;
  const standInName = `${home} · ${realName}`;
  const lab = SERVERS[there];
  const agents = await api(there, "GET", `/companies/${lab.companyId}/agents`);
  const standIn = agents.find((a) => a.name === standInName) ?? await api(there, "POST", `/companies/${lab.companyId}/agents`, {
    name: standInName,
    role: "general",
    title: `Agent auf Server ${home} (Verbund)`,
    capabilities: `Steht für ${realName} auf Server ${home}. Nur Nachrichten.`,
    adapterType: "http",
    adapterConfig: { url: `${BRIDGE}/wake/${there}`, method: "POST", timeoutMs: 5000 },
    runtimeConfig: { heartbeat: { enabled: false, intervalSec: 0, wakeOnDemand: true } },
  });
  const key = await api(there, "POST", `/agents/${standIn.id}/keys`, {
    name: "verbund", scope: { kind: "task_bridge", projectId: out.servers[there].projectId },
  });
  out.servers[there].stand_ins[standInName] = {
    id: standIn.id, key: key.token ?? key.key ?? key.plaintext ?? key.apiKey, remote: { server: home, agentId: realId, name: realName },
  };
}

fs.writeFileSync("/home/lab/verbund.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify({ ok: true, servers: Object.fromEntries(Object.entries(out.servers).map(([k, v]) => [k, { projectId: v.projectId, stand_ins: Object.keys(v.stand_ins) }])) }));
