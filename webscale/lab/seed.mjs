#!/usr/bin/env node
// Seeds the lab instance: one company, one lead agent and four working agents.
// Usage: node webscale/lab/seed.mjs [--real]
//   --real  additionally hires two real Claude agents (cost money, for quality checks).
// Prints the ids as JSON and writes them to $LAB_HOME/lab.json.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const base = process.env.LAB_URL || `http://127.0.0.1:${process.env.LAB_PORT || 3199}`;
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
// Named `claude` so Paperclip runs its hello probe on hire (custom names skip it and stay unverified).
const fakeClaude = path.join(here, "bin", "claude");
const workspace = path.join(labHome, "workspace");
fs.mkdirSync(workspace, { recursive: true });

async function api(method, p, body) {
  const res = await fetch(base + "/api" + p, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

const SCRIPTED = [
  { name: "Lena", role: "ceo", title: "Leitung", capabilities: "Plans the work, splits it into tasks and checks results." },
  { name: "Mia", role: "general", title: "Social Media", capabilities: "Writes posts and plans publishing." },
  { name: "Paul", role: "general", title: "Prüfung", capabilities: "Reviews work before it goes out." },
  { name: "Emil", role: "engineer", title: "Technik", capabilities: "Builds and tests code." },
  { name: "Sara", role: "general", title: "Verwaltung", capabilities: "Handles admin, mail and documents." },
];

const company = await api("POST", "/companies", {
  name: process.env.LAB_COMPANY || "Labor GmbH",
  description: "Testfirma des Webscale-Labors",
});

const agents = {};
for (const spec of SCRIPTED) {
  const agent = await api("POST", `/companies/${company.id}/agents`, {
    name: spec.name,
    role: spec.role,
    title: spec.title,
    capabilities: spec.capabilities,
    reportsTo: spec.role === "ceo" ? null : agents.Lena?.id ?? null,
    adapterType: "claude_local",
    adapterConfig: { engine: "cli", command: fakeClaude, cwd: workspace, env: { LAB_FAKE_MODEL: "claude-sonnet-4-5", ANTHROPIC_API_KEY: "lab-placeholder-not-a-key", LAB_TRACE_FILE: path.join(labHome, "fake-claude.trace.jsonl") } },
    runtimeConfig: { heartbeat: { enabled: false, intervalSec: 0, wakeOnDemand: true } },
  });
  agents[spec.name] = { id: agent.id, kind: "scripted" };
}

if (process.argv.includes("--real")) {
  for (const spec of [
    { name: "Clara", title: "Redaktion (echt)" },
    { name: "Ben", title: "Prüfung (echt)" },
  ]) {
    const agent = await api("POST", `/companies/${company.id}/agents`, {
      name: spec.name,
      role: "general",
      title: spec.title,
      reportsTo: agents.Lena.id,
      adapterType: "claude_local",
      adapterConfig: { engine: "cli", command: process.env.LAB_REAL_CLAUDE || "claude", cwd: workspace, model: process.env.LAB_REAL_MODEL || "claude-haiku-4-5" },
      runtimeConfig: { heartbeat: { enabled: false, intervalSec: 0, wakeOnDemand: true } },
    });
    agents[spec.name] = { id: agent.id, kind: "real" };
  }
}

const out = { url: base, companyId: company.id, issuePrefix: company.issuePrefix, agents };
fs.writeFileSync(path.join(labHome, "lab.json"), JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
