#!/usr/bin/env node
// Runs a lab scenario and reports Paperclip's own numbers.
// Usage: node webscale/lab/measure.mjs <scenario> [--count N] [--timeout 300] [--label text] [--hold-approvals] [--swap Mia:Sara]
// --hold-approvals leaves approvals pending (nobody answers) and stops once every task waits or is done.
// Scenarios: einfach, pruefung, leitung, freigabe, social, code, chips, blockiert, absturz,
//   mix, ergebnisse (social and code), medien (images in two versions, PDF, video, screenshot),
//   aktionen (pr, prrot, beitrag: results with a next step for M5), meldungen (einfach, freigabe, blockiert, absturz)
// Writes a JSON result to $LAB_HOME/results/<label>-<scenario>-<time>.json and prints a summary.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../../packages/db/package.json"));
const postgres = require("postgres");

const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const args = process.argv.slice(2);
const scenario = args[0] || "einfach";
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const count = Number(opt("count", 5));
const timeoutSec = Number(opt("timeout", 300));
const label = opt("label", "run");
const holdApprovals = args.includes("--hold-approvals");
// --swap Mia:Sara runs every scenario role of Mia on Sara (for an agent that is stuck).
const swap = opt("swap", null)?.split(":");
const swapped = (s) => !swap ? s : JSON.parse(JSON.stringify(s).replaceAll(`"${swap[0]}"`, `"${swap[1]}"`));

async function api(method, p, body) {
  const res = await fetch(lab.url + "/api" + p, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${p} -> ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

const work = (extra = []) => [
  { text: "Lese die Aufgabe und plane." },
  { tool: "Read", input: { file_path: "brief.md" }, output: "Brief gelesen." },
  { tool: "mcp__notion__create_page", input: { title: "Entwurf" }, output: "{\"id\":\"page_1\",\"url\":\"https://notion.so/page_1\"}" },
  { tool: "Bash", input: { command: "pnpm test" }, output: "Test Files  3 passed (3)\n     Tests  12 passed (12)" },
  ...extra,
];

const SCENARIOS = {
  blockiert: () => ({
    assignee: "Sara",
    title: "Rechnung an Kunden schicken",
    lab: { Sara: [{ text: "Ich bereite die Rechnung vor." }, { tool: "Read", input: { file_path: "kunde.md" }, output: "ok" }, { status: "blocked", comment: "Mir fehlt der Zugang zum Buchhaltungskonto.", unblock: "Zugang zum Buchhaltungskonto freigeben" }] },
  }),
  absturz: () => ({
    assignee: "Emil",
    title: "Export der Kundendaten",
    lab: { Emil: [{ text: "Ich starte den Export." }, { fail: "Export failed: connection to the database was refused" }] },
  }),
  einfach: () => ({
    assignee: "Mia",
    title: "Post für Montag schreiben",
    lab: { Mia: [...work(), { status: "done", comment: "Entwurf fertig und geprüft." }] },
  }),
  pruefung: () => ({
    assignee: "Mia",
    title: "Newsletter-Text mit Prüfung",
    lab: {
      Mia: [...work(), { handoff: "Paul", status: "todo", comment: "Bitte prüfen." }],
      Paul: [{ tool: "Read", input: { file_path: "newsletter.md" }, output: "ok" }, { status: "done", comment: "Geprüft, passt." }],
    },
  }),
  leitung: () => ({
    assignee: "Lena",
    title: "Kampagne vorbereiten",
    lab: {
      Lena: [
        { ifNoChildren: [{ text: "Ich teile die Arbeit auf." }, { subtasks: [
          { title: "Texte schreiben", assignee: "Mia", description: "lab: {\"*\": [{\"tool\":\"Write\",\"input\":{\"file_path\":\"texte.md\"},\"output\":\"ok\"},{\"status\":\"done\",\"comment\":\"Texte fertig.\"}]}" },
          { title: "Landingpage bauen", assignee: "Emil", description: "lab: {\"*\": [{\"tool\":\"Bash\",\"input\":{\"command\":\"pnpm build\"},\"output\":\"built in 3.1s\"},{\"status\":\"done\",\"comment\":\"Seite steht.\"}]}" },
          { title: "Rechnung anlegen", assignee: "Sara", description: "lab: {\"*\": [{\"tool\":\"mcp__gmail__send\",\"input\":{\"to\":\"kunde@example.com\"},\"output\":\"sent\"},{\"status\":\"done\",\"comment\":\"Rechnung verschickt.\"}]}" },
        ] }, { status: "in_progress", comment: "Drei Teilaufgaben verteilt." }] },
        { ifChildrenDone: [{ status: "done", comment: "Alle Teile erledigt, Kampagne steht." }] },
      ],
    },
  }),
  freigabe: () => ({
    assignee: "Mia",
    title: "Instagram-Post veröffentlichen",
    lab: {
      Mia: [
        { ifNoApproval: [...work(), { approval: { title: "Post veröffentlichen?", summary: "Entwurf liegt bei." } }, { status: "in_review", comment: "Wartet auf Freigabe." }] },
        { ifApproved: [{ tool: "mcp__instagram__publish", input: { post: "p1" }, output: "published" }, { status: "done", comment: "Veröffentlicht." }] },
      ],
    },
  }),
  social: () => ({
    assignee: "Mia",
    title: "Instagram-Woche vorbereiten",
    lab: {
      Mia: [
        { text: "Ich schreibe drei Entwürfe und lege die Bilder an." },
        { document: { key: "entwurf-montag", title: "Entwurf Montag", body: "Neue Woche, neue Ideen." } },
        { document: { key: "entwurf-mittwoch", title: "Entwurf Mittwoch", body: "Hinter den Kulissen." } },
        { document: { key: "entwurf-freitag", title: "Entwurf Freitag", body: "Wochenrückblick." } },
        { attachment: { name: "montag.png", contentType: "image/png", text: "png" } },
        { attachment: { name: "freitag.png", contentType: "image/png", text: "png" } },
        { workProduct: { type: "preview_url", provider: "custom", title: "Vorschau im Planer", url: "https://planner.example.com/week/1" } },
        { status: "done", comment: "Drei Entwürfe und zwei Bilder liegen bereit." },
      ],
    },
  }),
  code: () => ({
    assignee: "Emil",
    title: "Login-Fehler beheben",
    lab: {
      Emil: [
        { tool: "Bash", input: { command: "pnpm test auth" }, output: "Tests  14 passed (14)" },
        { workProduct: { type: "pull_request", provider: "github", title: "Fix login redirect", url: "https://github.com/example/app/pull/7",
          metadata: { repo: "example/app", number: 7, baseRef: "main", headRef: "fix/login", additions: 120, deletions: 30, changedFiles: 4, state: "open", draft: false } } },
        { status: "done", comment: "PR ist offen, Tests grün." },
      ],
    },
  }),
  medien: () => ({
    assignee: "Mia",
    title: "Kampagnenmaterial",
    lab: {
      Mia: [
        { text: "Ich baue das Banner, den Bericht und einen kurzen Clip." },
        { tool: "Bash", input: { command: "npx playwright screenshot http://localhost:5173/dashboard screenshot-dashboard.png" }, output: "Capturing screenshot into screenshot-dashboard.png" },
        { attachment: { file: "screenshot-dashboard.png", contentType: "image/png" } },
        { attachment: { file: "banner-v1.png", contentType: "image/png" } },
        { attachment: { file: "banner-v2.png", contentType: "image/png" } },
        { attachment: { file: "bericht.pdf", contentType: "application/pdf" } },
        { attachment: { file: "clip.mp4", contentType: "video/mp4" } },
        { status: "done", comment: "Banner in zwei Fassungen, Monatsbericht als PDF und ein Clip sind angehängt." },
      ],
    },
  }),
  // M5: results with a next step. Nobody clicks here; resultcardcheck.mjs does that in the browser.
  pr: () => ({
    assignee: "Emil",
    title: "Suchfeld reparieren",
    lab: {
      Emil: [
        { text: "Ich behebe den Fehler und öffne einen PR." },
        { tool: "Bash", input: { command: "pnpm test" }, output: "Tests  48 passed (48)" },
        { workProduct: { type: "pull_request", provider: "github", title: "Fix search field focus", url: "https://github.com/example/app/pull/12",
          metadata: { repo: "example/app", number: 12, baseRef: "main", headRef: "fix/search", additions: 14, deletions: 3, changedFiles: 2, state: "open", draft: false } } },
        { status: "done", comment: "PR ist offen, Tests grün. Bereit zum Mergen." },
      ],
      onAction: { Emil: { merge: [
        { tool: "Bash", input: { command: "gh pr merge 12 --squash" }, output: "✓ Squashed and merged pull request #12" },
        { reportAction: { outcome: "done", message: "Squashed and merged into main.", metadata: { state: "merged" } } },
        { comment: "PR #12 ist gemergt (Squash nach main)." },
      ] } },
    },
  }),
  prrot: () => ({
    assignee: "Emil",
    title: "Export beschleunigen",
    lab: {
      Emil: [
        { workProduct: { type: "pull_request", provider: "github", title: "Speed up CSV export", url: "https://github.com/example/app/pull/13",
          metadata: { repo: "example/app", number: 13, baseRef: "main", headRef: "perf/export", additions: 80, deletions: 20, changedFiles: 3, state: "open", draft: false } } },
        { status: "done", comment: "PR ist offen." },
      ],
      onAction: { Emil: { merge: [
        { tool: "Bash", input: { command: "gh pr merge 13 --squash" }, output: "X Pull request #13 is not mergeable: required status check \"test\" is failing", isError: true },
        { reportAction: { outcome: "failed", message: "Required check \"test\" is failing, so GitHub refused the merge." } },
        { comment: "Mergen ging nicht: Der Pflicht-Check „test“ ist rot. Ich schaue mir das an, wenn du willst." },
      ] } },
    },
  }),
  beitrag: () => ({
    assignee: "Mia",
    title: "Beitrag zum Jahresende planen",
    lab: {
      Mia: [
        { text: "Ich plane den Beitrag im Planer ein." },
        { workProduct: { type: "preview_url", provider: "custom", title: "Beitrag: Danke für 2026", url: "https://planner.example.com/posts/42",
          metadata: { kind: "scheduled_post", state: "scheduled", scheduledAt: "2026-12-30T09:00:00Z",
            actions: [{ key: "publish_now", label: "Publish now" }, { key: "reschedule", label: "Reschedule", input: "note" }] } } },
        { status: "done", comment: "Beitrag ist für den 30. Dezember, 9 Uhr, eingeplant." },
      ],
      onAction: { Mia: {
        publish_now: [
          { tool: "Bash", input: { command: "planner publish 42" }, output: "published https://social.example.com/p/42" },
          { reportAction: { outcome: "done", message: "Published.", metadata: { state: "published", scheduledAt: null, actions: [] } } },
          { comment: "Beitrag ist veröffentlicht." },
        ],
        reschedule: [
          { tool: "Bash", input: { command: "planner reschedule 42 --at 2026-12-31T10:00" }, output: "scheduled 2026-12-31T10:00:00Z" },
          { reportAction: { outcome: "done", message: "Moved to Dec 31, 10:00.", metadata: { scheduledAt: "2026-12-31T10:00:00Z" } } },
          { comment: "Beitrag ist auf den 31. Dezember, 10 Uhr, verschoben." },
        ],
      } },
    },
  }),
  chips: () => ({
    assignee: "Emil",
    title: "Release prüfen",
    lab: {
      Emil: [
        { text: "Ich prüfe Tests, API und Kalender." },
        { tool: "Bash", input: { command: "pnpm test" }, output: " Test Files  12 passed (12)\n      Tests  212 passed (212)\n   Duration  4.1s" },
        { tool: "Bash", input: { command: "pytest tests/api" }, output: "collected 215 items\n\n=================== 3 failed, 212 passed in 4.31s ===================", isError: true },
        { tool: "Bash", input: { command: "curl -i https://api.example.com/v1/orders/42" }, output: "HTTP/2 404\ncontent-type: application/json\n\n{\"error\":\"not found\"}" },
        { tool: "mcp__notion__create_page", input: { title: "Release-Notizen" }, output: "{\"id\":\"page_7\"}" },
        { tool: "mcp__gmail__send_email", input: { to: "team@example.com" }, output: "403 insufficient permissions", isError: true },
        { tool: "Bash", input: { command: "pnpm build" }, output: "built in 3.1s" },
        { status: "done", comment: "Tests: 212 grün, API-Tests 3 rot, Bestellung 42 fehlt (404), Notizen in Notion, Mail ging nicht raus." },
      ],
    },
  }),
};

function dbUrl() {
  const cfgPath = path.join(labHome, "home/instances/lab/config.json");
  const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
  const port = cfg.database?.embeddedPostgresPort ?? 54329;
  return `postgres://paperclip:paperclip@127.0.0.1:${port}/paperclip`;
}

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agentId = (name) => agents.find((a) => a.name === name)?.id;

const names = scenario === "mix" ? ["einfach", "pruefung", "leitung", "freigabe"]
  : scenario === "ergebnisse" ? ["social", "code"]
  : scenario === "aktionen" ? ["pr", "prrot", "beitrag"]
  : scenario === "meldungen" ? ["einfach", "freigabe", "blockiert", "absturz"] : [scenario];
const created = [];
const t0 = Date.now();
// Paperclip returns the existing task for an identical create, so every run tags its titles.
const tag = t0.toString(36).slice(-5);
for (let i = 0; i < count; i++) {
  const s = swapped(SCENARIOS[names[i % names.length]]());
  const issue = await api("POST", `/companies/${lab.companyId}/issues`, {
    title: `${s.title} #${i + 1} (${tag})`,
    description: `Laborszenario ${names[i % names.length]}.\n\nlab: ${JSON.stringify(s.lab)}`,
    status: "todo",
    assigneeAgentId: agentId(s.assignee),
  });
  created.push({ id: issue.id, identifier: issue.identifier, scenario: names[i % names.length], createdAt: Date.now() });
}

// Approve pending approvals like a person would, a few seconds after they appear.
const approved = new Set();
const deadline = Date.now() + timeoutSec * 1000;
const sql = postgres(dbUrl(), { max: 2, onnotice: () => {} });
const ids = created.map((c) => c.id);
let finished = [];
while (Date.now() < deadline) {
  const approvals = holdApprovals ? [] : await api("GET", `/companies/${lab.companyId}/approvals?status=pending`).catch(() => []);
  for (const a of Array.isArray(approvals) ? approvals : []) {
    if (approved.has(a.id)) continue;
    approved.add(a.id);
    await api("POST", `/approvals/${a.id}/approve`, { decisionNote: "Lab: ok" }).catch((e) => console.error("approve failed", e.message));
  }
  const rows = await sql`select id, status from issues where id = any(${ids})`;
  finished = rows.filter((r) => r.status === "done");
  if (finished.length === ids.length) break;
  if (holdApprovals && rows.every((r) => r.status === "done" || r.status === "in_review")) break;
  // A blocked task waits for a person; a crashing one never settles and ends with the timeout.
  if (rows.every((r) => r.status === "done" || r.status === "blocked")) break;
  await new Promise((r) => setTimeout(r, 1000));
}

// Cost accounting runs after a run finishes; give it a moment.
await new Promise((r) => setTimeout(r, 5000));
const issues = await sql`
  select id, identifier, status, created_at, completed_at, assignee_agent_id
  from issues where id = any(${ids}) or parent_id = any(${ids})`;
const allIds = issues.map((i) => i.id);
const runs = await sql`
  select id, issue_id, agent_id, status, started_at, finished_at, usage_json,
         coalesce((usage_json->>'costUsd')::numeric, 0) as reported_usd
  from heartbeat_runs where issue_id = any(${allIds})`;
const wakes = await sql`
  select status, count(*)::int as n, sum(coalesced_count)::int as coalesced
  from agent_wakeup_requests
  where company_id = ${lab.companyId} and created_at >= to_timestamp(${t0 / 1000})
  group by status`;
const costs = await sql`
  select coalesce(sum(input_tokens),0)::bigint as input, coalesce(sum(cached_input_tokens),0)::bigint as cached,
         coalesce(sum(output_tokens),0)::bigint as output, coalesce(sum(cost_cents),0)::numeric as cents
  from cost_events where issue_id = any(${allIds})`;
const dupRuns = await sql`
  select issue_id, agent_id, count(*)::int as n from heartbeat_runs
  where issue_id = any(${allIds}) and status = 'running' group by 1,2 having count(*) > 1`;
await sql.end();

const top = issues.filter((i) => ids.includes(i.id));
const durations = top
  .filter((i) => i.status === "done" && i.completed_at)
  .map((i) => (new Date(i.completed_at) - new Date(i.created_at)) / 1000)
  .sort((a, b) => a - b);
const median = (xs) => (xs.length ? xs[Math.floor((xs.length - 1) / 2)] : null);
const result = {
  label,
  scenario,
  count,
  at: new Date(t0).toISOString(),
  done: `${top.filter((i) => i.status === "done").length}/${top.length}`,
  subtasksDone: `${issues.filter((i) => !ids.includes(i.id) && i.status === "done").length}/${issues.length - top.length}`,
  stuck: top.filter((i) => i.status !== "done").map((i) => `${i.identifier}:${i.status}`),
  medianSecondsToDone: median(durations),
  maxSecondsToDone: durations.at(-1) ?? null,
  runs: runs.length,
  runsPerTask: Number((runs.length / top.length).toFixed(2)),
  failedRuns: runs.filter((r) => ["failed", "timed_out", "error"].includes(r.status)).length,
  duplicateConcurrentRuns: dupRuns.length,
  wakeups: Object.fromEntries(wakes.map((w) => [w.status, w.n])),
  tokens: { input: Number(costs[0].input), cached: Number(costs[0].cached), output: Number(costs[0].output) },
  costUsd: Number(costs[0].cents) / 100,
  reportedCostUsd: Number(runs.reduce((sum, r) => sum + Number(r.reported_usd), 0).toFixed(4)),
  costUsdPerTask: Number((Number(costs[0].cents) / 100 / top.length).toFixed(4)),
  issues: created.map((c) => c.identifier),
};
fs.mkdirSync(path.join(labHome, "results"), { recursive: true });
const file = path.join(labHome, "results", `${label}-${scenario}-${Date.now()}.json`);
fs.writeFileSync(file, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
