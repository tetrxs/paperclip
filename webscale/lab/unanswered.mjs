#!/usr/bin/env node
// M5: makes a result card's action request look unanswered (requested N minutes
// ago, no outcome), so the card's "no answer yet" state can be looked at.
//   labrun /home/lab/unanswered.mjs --task LAB-195 [--minutes 20] [--action merge]
// Then: resultcardcheck.mjs --task LAB-195 --shot /tmp/m5-unanswered
// Data: `measure.mjs aktionen`. Changes only the work product's metadata.

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const api = async (method, url, body) => {
  const res = await fetch(`${lab.url}/api${url}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`${method} ${url}: ${res.status} ${await res.text()}`);
  return res.json();
};

const issue = await api("GET", `/issues/${opt("task")}`);
const products = await api("GET", `/issues/${issue.id}/work-products`);
const product = (Array.isArray(products) ? products : products.items ?? []).find((p) => Array.isArray(p.metadata?.actions) && p.metadata.actions.length);
if (!product) throw new Error("no work product with actions on this task");
const wanted = opt("action", null);
const action = product.metadata.actions.find((a) => !wanted || a.key === wanted) ?? product.metadata.actions[0];
const { lastAction: _drop, ...rest } = product.metadata;
const requestedAt = new Date(Date.now() - Number(opt("minutes", 20)) * 60_000).toISOString();
await api("PATCH", `/work-products/${product.id}`, {
  metadata: { ...rest, pendingAction: { key: action.key, label: action.label, requestedAt, agentId: issue.assigneeAgentId ?? null } },
});
console.log(JSON.stringify({ task: issue.identifier, workProduct: product.id, action: action.key, requestedAt }));
