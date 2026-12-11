#!/usr/bin/env node
// Ground truth for timelinecheck.mjs, straight from the lab database: who ran
// a task and for how long (heartbeat_runs), and how long it sat in review or
// blocked (status changes), minus time a run was active.
//   labrun webscale/lab/timeline-truth.mjs LAB-173:pruefung LAB-175:leitung ...
// Writes $LAB_HOME/results/timeline-truth-<tag>.json and prints the path.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const postgres = createRequire(path.join(here, "../../packages/db/package.json"))("postgres");
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const cfg = JSON.parse(fs.readFileSync(path.join(labHome, "home/instances/lab/config.json"), "utf8"));
const sql = postgres(`postgres://paperclip:paperclip@127.0.0.1:${cfg.database?.embeddedPostgresPort ?? 54329}/paperclip`, { max: 1, onnotice: () => {} });

const t = (v) => (v ? new Date(v).getTime() : null);
function union(intervals) {
  const sorted = intervals.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const length = (intervals) => intervals.reduce((sum, [a, b]) => sum + (b - a), 0);
function minus(intervals, cut) {
  let rest = intervals;
  for (const [ca, cb] of cut) {
    rest = rest.flatMap(([a, b]) => (cb <= a || ca >= b ? [[a, b]] : [[a, Math.min(b, ca)], [Math.max(a, cb), b]].filter(([x, y]) => y > x)));
  }
  return rest;
}

const out = [];
try {
  for (const arg of process.argv.slice(2)) {
    const [identifier, scenario = ""] = arg.split(":");
    const [issue] = await sql`select id, status, created_at, completed_at, cancelled_at from issues where identifier = ${identifier}`;
    if (!issue) throw new Error(`no task ${identifier}`);
    const now = Date.now();
    const open = !["done", "cancelled"].includes(issue.status);
    const start = t(issue.created_at);
    const end = open ? now : t(issue.completed_at ?? issue.cancelled_at);
    const runs = await sql`select r.started_at, r.finished_at, a.name from heartbeat_runs r join agents a on a.id = r.agent_id where r.issue_id = ${issue.id} and r.started_at is not null order by r.started_at`;
    const byAgent = {};
    const workers = [];
    for (const run of runs) {
      const a = Math.max(start, t(run.started_at));
      const b = Math.min(end, t(run.finished_at) ?? end);
      (byAgent[run.name] ??= []).push([a, b]);
      if (workers[workers.length - 1] !== run.name) workers.push(run.name);
    }
    const workingMs = Object.fromEntries(Object.entries(byAgent).map(([name, iv]) => [name, length(union(iv))]));
    const allRuns = union(Object.values(byAgent).flat());
    // Status over time from the activity log's recorded transitions.
    const events = await sql`select action, created_at, details from activity_log where entity_type = 'issue' and entity_id = ${issue.id} order by created_at`;
    const statusAt = [];
    for (const e of events) {
      const d = e.details ?? {};
      const to = e.action === "issue.created" ? d.status : d.changes?.status?.to ?? (e.action === "issue.checked_out" ? d.status : undefined);
      if (to) statusAt.push([t(e.created_at), to]);
    }
    const spans = (status) => statusAt.flatMap(([at, s], i) => (s === status ? [[Math.max(start, at), Math.min(end, statusAt[i + 1]?.[0] ?? end)]] : []));
    out.push({
      identifier,
      scenario,
      open,
      totalMs: open ? null : end - start,
      workers,
      workingMs,
      reviewMs: length(minus(union(spans("in_review")), allRuns)),
      blockedMs: length(minus(union(spans("blocked")), allRuns)),
    });
  }
} finally {
  await sql.end();
}
const file = path.join(labHome, "results", `timeline-truth-${Date.now().toString(36).slice(-5)}.json`);
fs.writeFileSync(file, JSON.stringify(out, null, 2));
console.log(file);
