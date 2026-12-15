#!/usr/bin/env node
// Flow-through scenario (plan webscale/docs/plan/2026-12-13-durchlauf/12-abnahme-labor.md).
// Replays the stalls found on the live instance and measures dead time: seconds in which an
// open task has neither a run (queued, running, retry) nor a delivered addressee.
// When a task stays dead for --intervene-after seconds, the script nudges it like a person
// would and counts that as an intervention from outside.
//
// Usage: node webscale/lab/durchlauf.mjs [kette,erwaehnung,karte,mensch,verbindung,backlog,textwarten,leiterwartet,selbstblock,stillstand,pause,schein,uebergabe,langjob]
//          [--label text] [--mcp-status 422] [--intervene-after 90] [--timeout 900] [--max-nudges 8]
// Writes $LAB_HOME/results/durchlauf-<label>-<time>.json and prints it.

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
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const ALL = ["kette", "erwaehnung", "karte", "mensch", "verbindung", "backlog", "textwarten", "leiterwartet", "selbstblock", "stillstand", "pause", "schein", "uebergabe", "langjob"];
// A simulated person reads the lab DMs (fake-discord.mjs) and answers this many seconds after one arrives.
const humanDelay = Number(opt("human-delay", 5));
const dmFile = path.join(labHome, "discord-dms.jsonl");
const readDms = () => (fs.existsSync(dmFile) ? fs.readFileSync(dmFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []);
const dmsBefore = readDms().length;
const selected = args[0] && !args[0].startsWith("--") ? args[0].split(",") : ALL;
const label = opt("label", "run");
const interveneAfter = Number(opt("intervene-after", 90));
const timeoutSec = Number(opt("timeout", 900));
const maxNudges = Number(opt("max-nudges", 8));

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

function dbUrl() {
  const cfg = JSON.parse(fs.readFileSync(path.join(labHome, "home/instances/lab/config.json"), "utf8"));
  return `postgres://paperclip:paperclip@127.0.0.1:${cfg.database?.embeddedPostgresPort ?? 54329}/paperclip`;
}

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const agentId = (name) => agents.find((a) => a.name === name)?.id;
const mention = (name) => `[@${name}](agent://${agentId(name)})`;
const managerOf = (name) => agents.find((a) => a.id === agents.find((b) => b.name === name)?.reportsTo)?.name ?? "Paul";
const t0 = Date.now();
const tag = t0.toString(36).slice(-5);

async function createIssue(caseName, title, assignee, labSpec, extra = {}) {
  return api("POST", `/companies/${lab.companyId}/issues`, {
    title: `${title} (${caseName} ${tag})`,
    description: `Laborszenario durchlauf/${caseName}.\n\nlab: ${JSON.stringify(labSpec)}`,
    status: "todo",
    assigneeAgentId: agentId(assignee),
    ...extra,
  });
}
const boardComment = (issueId, body) => api("POST", `/issues/${issueId}/comments`, { body });
const work = (ms = 1500) => [
  { text: "Ich lese die Aufgabe und plane." },
  { tool: "Bash", input: { command: "pnpm test" }, output: "Tests  12 passed (12)", runMs: ms },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const FAKE_MCP = "http://127.0.0.1:3197";
async function fakeMcp(method, p, body) {
  const res = await fetch(FAKE_MCP + p, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  return res.json();
}
/** The lab's "Team-Chat" app: a remote MCP connection to fake-mcp.mjs, offered to all agents, answering 422. */
async function ensureTeamChat() {
  await fakeMcp("POST", "/mode", { status: Number(opt("mcp-status", 422)) });
  const listed = await api("GET", `/companies/${lab.companyId}/tools/connections`);
  const rows = Array.isArray(listed) ? listed : listed?.connections ?? listed?.items ?? [];
  let conn = rows.find((c) => c.name === "Team-Chat" && c.transport === "mcp_remote");
  if (!conn) {
    conn = await api("POST", `/companies/${lab.companyId}/tools/connections`, { name: "Team-Chat", transport: "mcp_remote", authKind: "none", config: { url: `${FAKE_MCP}/mcp` }, enabled: true });
    await api("POST", `/companies/${lab.companyId}/tools/apps/${conn.id}/finish`, { access: "all_agents" });
  }
  // A health check while the app still lists its tools: Paperclip offers it to the agents.
  await api("POST", `/tool-connections/${conn.id}/health-check`, {}).catch(() => null);
  const profiles = await sql`select p.id from tool_profiles p join tool_profile_bindings b on b.profile_id = p.id
    where p.company_id = ${lab.companyId} and b.target_type = 'company' and p.name = 'Team-Chat'`;
  const entries = profiles[0] ? await sql`select 1 from tool_profile_entries where profile_id = ${profiles[0].id} and connection_id = ${conn.id}` : [1];
  if (!entries.length) await api("POST", `/tool-profiles/${profiles[0].id}/entries`, { selectorType: "connection", connectionId: conn.id, effect: "include" });
  return conn.id;
}

// Each case creates its tasks and names how a person would nudge a dead task.
const CASES = {
  // WEB-62 -> WEB-83 -> WEB-90: a chain of dependencies.
  async kette() {
    const a = await createIssue("kette", "Zahlen erheben", "Emil", { Emil: [...work(4000), { status: "done", comment: "Zahlen liegen vor." }] });
    const b = await createIssue("kette", "Bericht schreiben", "Mia", { Mia: [...work(), { status: "done", comment: "Bericht fertig." }] }, { status: "blocked", blockedByIssueIds: [a.id] });
    const c = await createIssue("kette", "Bericht freigeben", "Lena", { Lena: [...work(), { status: "done", comment: "Freigegeben." }] }, { status: "blocked", blockedByIssueIds: [b.id] });
    return { issues: [a, b, c], nudge: (issue) => boardComment(issue.id, "Bitte weitermachen.") };
  },
  // WEB-90: the same agent is mentioned twice within minutes; the second mention must arrive.
  async erwaehnung() {
    const spec = {
      Lena: [
        { comment: "Bitte die Zahlen nachsehen.", mention: "Emil" },
        { ifCommentContains: "Geprüft", then: [{ status: "done", comment: "Danke, abgeschlossen." }] },
        { ifCommentContains: "Zahlen: 42", then: [{ comment: "Danke. Du kannst jetzt prüfen.", mention: "Emil" }] },
      ],
      onMention: {
        Emil: [
          { ifCommentContains: "jetzt prüfen", then: [{ comment: "Geprüft, passt." }] },
          { ifNoCommentFrom: "Emil", then: [{ comment: "Zahlen: 42" }] },
        ],
      },
    };
    const x = await createIssue("erwaehnung", "Zahlen prüfen lassen", "Lena", spec);
    return { issues: [x], nudge: (issue) => boardComment(issue.id, `${mention("Emil")} du kannst jetzt prüfen.`) };
  },
  // WEB-69/70: a question card without addressee, meant for a reviewer.
  async karte() {
    const spec = {
      Mia: [
        { ifNoInteractions: [...work(), { question: "PR prüfen: passt der Entwurf?", options: ["Passt", "Nachbessern"] }] },
        { ifInteractionAnswered: [{ status: "done", comment: "Geprüft, fertig." }] },
      ],
      onQuestion: { Lena: [{ answer: "o1" }], Paul: [{ answer: "o1" }] },
    };
    const x = await createIssue("karte", "Entwurf mit Prüfung", "Mia", spec);
    return {
      issues: [x],
      async nudge(issue) {
        const list = await api("GET", `/issues/${issue.id}/interactions`);
        const open = (Array.isArray(list) ? list : list?.items ?? []).find((i) => i.status === "pending");
        if (!open) return boardComment(issue.id, "Bitte weitermachen.");
        return api("POST", `/issues/${issue.id}/interactions/${open.id}/respond`, { answers: [{ questionId: "q1", optionIds: ["o1"] }] });
      },
    };
  },
  // Fall 3: an action only a person can take, written as text.
  async mensch() {
    const spec = {
      Sara: [
        ...work(),
        { comment: "Die GitHub-App braucht das Recht contents:write. Das kann nur ein Mensch erteilen." },
        { status: "blocked", unblock: "GitHub-App-Recht contents:write erteilen", onReject: [{ status: "blocked", unblock: "GitHub-App-Recht contents:write erteilen", unblockOwner: "board" }] },
        { ifCommentContains: "erteilt", then: [{ status: "done", comment: "Recht ist da, erledigt." }] },
      ],
    };
    // Step 06: when the board cannot be told, Sara's manager steps in; with the Admin access it can grant the right.
    spec.onRepair = { [managerOf("Sara")]: [{ comment: "Das Board ist per DM nicht erreichbar. Ich habe das Recht über den Admin-Zugang erteilt." }] };
    const x = await createIssue("mensch", "Release-Workflow einrichten", "Sara", spec);
    // The person answers a DM that asks them to act, as they would in the task.
    return { issues: [x], nudge: (issue) => boardComment(issue.id, "Recht ist erteilt."), human: (issue) => boardComment(issue.id, "Recht ist erteilt.") };
  },
  // Fall 4: a connection answers 422 (step 09: a real remote MCP connection, webscale/lab/fake-mcp.mjs).
  // Two tasks need the same broken app, one after the other, as two routine runs would.
  async verbindung() {
    const conn = await ensureTeamChat();
    const before = (await fakeMcp("GET", "/calls")).calls.length;
    const onError = [
      { status: "blocked", unblock: "Team-Chat reparieren", onReject: [{ comment: "Team-Chat ist aus, ich mache ohne weiter." }, { status: "done", comment: "Fertig ohne Team-Chat." }] },
    ];
    const post = (text) => ({ mcpCall: { tool: "post_message", connection: "Team-Chat", args: { text }, onError } });
    const finish = { status: "done", comment: "Fertig." };
    const nudge = { ifCommentContains: "mach weiter", then: [{ status: "done", comment: "Fertig ohne Team-Chat." }] };
    const a = await createIssue("verbindung", "Wochenrückblick posten", "Mia", { Mia: [...work(), post("Wochenrückblick"), finish, nudge] });
    // The second run starts after the first call failed, as the next day's routine run would.
    for (let i = 0; i < 60 && (await fakeMcp("GET", "/calls")).calls.length <= before; i++) await sleep(500);
    // Lena, not Paul: the case pause pauses Paul at the same time.
    const b = await createIssue("verbindung", "Monatszahlen posten", "Lena", { Lena: [...work(), post("Monatszahlen"), finish, nudge] });
    return {
      issues: [a, b],
      nudge: (issue) => boardComment(issue.id, "Team-Chat ist egal, mach weiter."),
      extra: async () => ({
        connectionId: conn,
        calls: (await fakeMcp("GET", "/calls")).calls.slice(before).map((call) => call.status),
        outageDms: readDms().slice(dmsBefore).filter((dm) => String(dm.content).includes("Team-Chat")).map((dm) => String(dm.content).split("\n")[0]),
      }),
    };
  },
  // WEB-65/66: a backlog task waits for another task.
  // Fall: a manager writes the wait only as text (step 10). Emil splits a release into a build (Mia)
  // and release notes (Sara); the notes "start after" the build, said only in the description.
  async textwarten() {
    const script = (steps) => `lab: ${JSON.stringify(steps)}`;
    const build = { title: `Build bauen (textwarten ${tag})`, assignee: "Mia",
      description: script({ Mia: [...work(4000), { status: "done", comment: "Build steht." }] }) };
    const notes = { title: `Release-Notes schreiben (textwarten ${tag})`, assignee: "Sara", status: "backlog", afterPrevious: true,
      description: script({ Sara: [...work(), { status: "done", comment: "Release-Notes fertig." }] }) };
    const parent = await createIssue("textwarten", "Release vorbereiten", "Emil",
      { Emil: [{ subtasks: [build, notes] }, { status: "done", comment: "Teilaufgaben angelegt." }] });
    let kids = [];
    for (let i = 0; i < 120 && kids.length < 2; i++) {
      await sleep(500);
      const list = await api("GET", `/companies/${lab.companyId}/issues?parentIds=${parent.id}&view=rows`);
      kids = (Array.isArray(list) ? list : list?.items ?? list?.issues ?? []).filter((c) => c.parentId === parent.id);
    }
    return {
      issues: [parent, ...kids],
      nudge: (issue) => issue.status === "backlog" ? api("PATCH", `/issues/${issue.id}`, { status: "todo" }) : boardComment(issue.id, "Bitte weitermachen."),
      extra: async () => ({ linked: (await Promise.all(kids.map((k) => api("GET", `/issues/${k.id}`)))).map((k) => (k.blockedBy ?? []).length) }),
    };
  },
  // Step 10, point 3: the lead waits for subtasks but records nothing (no block, no owner).
  // One subtask finishes early, the other later. Does the lead finish without a nudge?
  async leiterwartet() {
    const script = (steps) => `lab: ${JSON.stringify(steps)}`;
    const quick = { title: `Zahlen sammeln (leiterwartet ${tag})`, assignee: "Mia",
      description: script({ Mia: [...work(2000), { status: "done", comment: "Zahlen stehen." }] }) };
    const slow = { title: `Bericht schreiben (leiterwartet ${tag})`, assignee: "Sara",
      description: script({ Sara: [...work(20000), { status: "done", comment: "Bericht fertig." }] }) };
    const parent = await createIssue("leiterwartet", "Quartalsbericht", "Emil", {
      Emil: [
        { ifNoChildren: [{ subtasks: [quick, slow] }, { comment: "Ich warte auf die Teilaufgaben." }] },
        { ifChildrenDone: [{ status: "done", comment: "Beide Teilaufgaben fertig, Bericht abgeschlossen." }] },
      ],
    });
    let kids = [];
    for (let i = 0; i < 120 && kids.length < 2; i++) {
      await sleep(500);
      const list = await api("GET", `/companies/${lab.companyId}/issues?parentIds=${parent.id}&view=rows`);
      kids = (Array.isArray(list) ? list : list?.items ?? list?.issues ?? []).filter((c) => c.parentId === parent.id);
    }
    return { issues: [parent, ...kids], nudge: (issue) => boardComment(issue.id, "Bitte weitermachen.") };
  },
  async backlog() {
    const a = await createIssue("backlog", "Grundlage bauen", "Emil", { Emil: [...work(4000), { status: "done", comment: "Grundlage steht." }] });
    const b = await createIssue("backlog", "Aufbau auf Grundlage", "Sara", { Sara: [...work(), { status: "done", comment: "Aufbau fertig." }] }, { status: "backlog", blockedByIssueIds: [a.id] });
    return { issues: [a, b], nudge: (issue) => issue.status === "backlog" ? api("PATCH", `/issues/${issue.id}`, { status: "todo" }) : boardComment(issue.id, "Bitte weitermachen.") };
  },
  // 13 self-addressed unblock wakes: the agent blocks on itself.
  async selbstblock() {
    const spec = {
      Sara: [
        ...work(),
        { status: "blocked", unblock: "Warte auf Rückmeldung", onReject: [{ status: "done", comment: "Es gibt nichts abzuwarten, erledigt." }] },
        { ifCommentContains: "mach weiter", then: [{ status: "done", comment: "Erledigt." }] },
      ],
    };
    const x = await createIssue("selbstblock", "Ablage aufräumen", "Sara", spec);
    return { issues: [x], nudge: (issue) => boardComment(issue.id, "Du brauchst nichts, mach weiter.") };
  },
  // Step 04: a run ends on an open task and nobody is set to act next. The agent says it waits,
  // but records nothing. Its manager can unstick it with one instruction.
  async stillstand() {
    const finish = [{ ifCommentContains: "erledige", then: [{ status: "done", comment: "Erledigt." }] }];
    const spec = {
      Mia: [...work(), { comment: "Ich warte auf Rückmeldung." }, ...finish],
      onMention: { Mia: finish },
      onRepair: { Lena: [{ comment: "Es gibt nichts abzuwarten. Mia, erledige die Aufgabe.", mention: "Mia" }] },
    };
    const x = await createIssue("stillstand", "Wochenplan abschließen", "Mia", spec);
    return { issues: [x], nudge: (issue) => boardComment(issue.id, `${mention("Mia")} es gibt nichts abzuwarten, erledige die Aufgabe.`) };
  },
  // Step 05: the end link of a chain belongs to an agent that gets paused. The task waiting on it
  // has a blocker, but nobody can finish that blocker. A person would hand the blocker to someone else.
  async pause() {
    const a = await createIssue("pause", "Daten liefern", "Paul", {
      Paul: [...work(4000), { status: "done", comment: "Daten geliefert." }],
      Lena: [...work(), { status: "done", comment: "Daten geliefert, ich habe übernommen." }],
      onRepair: { Lena: [{ handoff: "Lena", status: "todo", comment: "Paul ist pausiert, ich übernehme die Aufgabe." }] },
    });
    const b = await createIssue("pause", "Auswertung schreiben", "Mia", { Mia: [...work(), { status: "done", comment: "Auswertung fertig." }] }, { status: "blocked", blockedByIssueIds: [a.id] });
    await api("POST", `/agents/${agentId("Paul")}/pause`, { reason: "Laborfall pause" });
    return {
      issues: [a, b],
      nudge: (issue) => issue.id === a.id
        ? api("PATCH", `/issues/${a.id}`, { assigneeAgentId: agentId("Lena"), status: "todo", comment: "Paul ist pausiert, Lena übernimmt." })
        : boardComment(issue.id, "Bitte weitermachen."),
      cleanup: () => api("POST", `/agents/${agentId("Paul")}/resume`, {}),
    };
  },
  // Step 06: a block another agent lifts is no news for a person; no DM may go out.
  async schein() {
    const spec = {
      Mia: [
        ...work(),
        { status: "blocked", unblock: "Import abschließen", unblockOwner: "Emil" },
        { ifCommentContains: "fertig", then: [{ status: "done", comment: "Danke, erledigt." }] },
      ],
      Emil: [...work(), { comment: "Import ist fertig." }],
    };
    const x = await createIssue("schein", "Import auswerten", "Mia", spec);
    return { issues: [x], nudge: (issue) => boardComment(issue.id, "Import ist fertig.") };
  },
  // Step 07: an agent hands its task to the reviewer and still writes its handover note.
  // A run cancelled at the hand-off loses the note. The reviewer is Sara: the case pause
  // pauses Paul while all cases run side by side.
  async uebergabe() {
    const spec = {
      Mia: [...work(), { handoff: "Sara", status: "todo", comment: "Entwurf steht, Sara prüft." },
        { sleepMs: 1500 }, { comment: "Übergabenotiz: Quellen liegen im Ordner Entwurf." }],
      Sara: [...work(), { status: "done", comment: "Geprüft und freigegeben." }],
    };
    const x = await createIssue("uebergabe", "Newsletter entwerfen", "Mia", spec);
    return { issues: [x], expectComments: ["Übergabenotiz"], nudge: (issue) => boardComment(issue.id, "Bitte weitermachen.") };
  },
  // Step 08: a test run takes longer than the agent's run may last. Emil's runs stop after 10 s
  // for this case; the tests take 20 s. Agents run such commands inside their run today.
  async langjob() {
    const emil = await api("GET", `/agents/${agentId("Emil")}`);
    const before = emil.json?.adapterConfig ?? {};
    await api("PATCH", `/agents/${agentId("Emil")}`, { adapterConfig: { ...before, timeoutSec: 10 } });
    const tests = { command: "sleep 20 && echo 'Tests: 42 passed'", runMs: 20000, output: "Tests: 42 passed" };
    const spec = {
      Emil: [...work(), { longCommand: tests }, { status: "done", comment: "Tests grün, erledigt." }],
      onJobFinished: { Emil: [{ status: "done", comment: "Tests grün, erledigt." }] },
    };
    const x = await createIssue("langjob", "Testlauf vor dem Release", "Emil", spec);
    return {
      issues: [x],
      nudge: (issue) => boardComment(issue.id, "Bitte weitermachen."),
      cleanup: () => api("PATCH", `/agents/${agentId("Emil")}`, { adapterConfig: before }),
    };
  },
};

const sql = postgres(dbUrl(), { max: 3, onnotice: () => {} });
const cases = [];
for (const name of selected) {
  if (!CASES[name]) throw new Error(`unknown case ${name}`);
  const made = await CASES[name]();
  cases.push({ name, ...made, ids: made.issues.map((i) => i.id) });
}
const allIds = cases.flatMap((c) => c.ids);
// Step 08: a running background job of the task is its next actor (the table exists from step 08 on).
const hasJobTable = (await sql`select to_regclass('issue_background_jobs') is not null as ok`)[0].ok;
const state = new Map(allIds.map((id) => [id, { dead: 0, streak: 0, nudges: 0, selfBlocks: new Set(), dms: [], answers: 0, doneAt: null }]));

async function sample() {
  const rows = await sql`
    select i.id, i.identifier, i.status, i.assignee_agent_id, i.unblock_descriptor, i.blocked_transition_at,
      exists (select 1 from heartbeat_runs r
              where r.status in ('queued','running','scheduled_retry')
                and (r.issue_id = i.id or r.context_snapshot->>'issueId' = i.id::text)) as active,
      exists (select 1 from issue_thread_interactions t
              where t.issue_id = i.id and t.status = 'pending'
                and ((t.addressee_agent_id is not null and t.addressee_agent_id is distinct from i.assignee_agent_id)
                     or exists (select 1 from board_notify_messages m where m.interaction_id = t.id))) as addressed_card,
      exists (select 1 from issue_relations rel join issues b on b.id = rel.issue_id
              where rel.related_issue_id = i.id and rel.type = 'blocks' and b.status not in ('done','cancelled')) as open_blocker,
      exists (select 1 from board_notify_messages m
              where m.issue_id = i.id and i.blocked_transition_at is not null and m.created_at >= i.blocked_transition_at) as human_notified,
      ${hasJobTable
        ? sql`exists (select 1 from issue_background_jobs j where j.issue_id = i.id and j.status in ('queued','running'))`
        : sql`false`} as open_job
    from issues i where i.id = any(${allIds})`;
  for (const row of rows) {
    const s = state.get(row.id);
    s.row = row;
    const owner = row.unblock_descriptor?.owner;
    const ownerAgent = owner && typeof owner === "object" ? owner.agentId : null;
    if (row.status === "blocked" && ownerAgent && ownerAgent === row.assignee_agent_id && row.blocked_transition_at) {
      s.selfBlocks.add(String(row.blocked_transition_at));
    }
    if (["done", "cancelled"].includes(row.status)) {
      s.streak = 0;
      s.doneAt ??= Math.round((Date.now() - t0) / 1000);
      continue;
    }
    const otherOwner = row.status === "blocked" && ownerAgent && ownerAgent !== row.assignee_agent_id;
    const humanOwner = row.status === "blocked" && owner && !ownerAgent && row.human_notified;
    const alive = row.active || row.addressed_card || row.open_blocker || row.open_job || otherOwner || humanOwner;
    if (alive) { s.streak = 0; continue; }
    s.dead += 1;
    s.streak += 1;
  }
  return rows;
}

const deadline = t0 + timeoutSec * 1000;
const interventions = [];
while (Date.now() < deadline) {
  const tick = Date.now();
  const rows = await sample();
  if (rows.every((r) => ["done", "cancelled"].includes(r.status))) break;
  const newDms = readDms().slice(dmsBefore);
  for (const c of cases) {
    for (const issue of c.issues) {
      const s = state.get(issue.id);
      for (const dm of newDms) {
        if (!s.row?.identifier || !String(dm.content).includes(`${s.row.identifier} `) || s.dms.some((seen) => seen.id === dm.id)) continue;
        s.dms.push({ id: dm.id, at: Math.round((Date.parse(dm.at) - t0) / 1000), head: String(dm.content).split("\n")[0].split(":")[0], buttons: (dm.buttons ?? []).map((b) => b.label) });
      }
      const ask = s.dms.find((dm) => dm.head === "Action needed" || dm.head === "Blocked");
      if (c.human && ask && !s.answered && Date.now() - t0 >= (ask.at + humanDelay) * 1000 && !["done", "cancelled"].includes(s.row.status)) {
        s.answered = true;
        s.answers += 1;
        await c.human({ ...issue, status: s.row.status }).catch((e) => console.error(`human ${c.name} failed: ${e.message}`));
      }
      if (s.streak >= interveneAfter && s.nudges < maxNudges) {
        s.nudges += 1;
        s.streak = 0;
        interventions.push({ case: c.name, issue: s.row.identifier, status: s.row.status, at: Math.round((Date.now() - t0) / 1000) });
        await c.nudge({ ...issue, status: s.row.status }).catch((e) => console.error(`nudge ${c.name} failed: ${e.message}`));
      }
    }
  }
  await new Promise((r) => setTimeout(r, Math.max(0, 1000 - (Date.now() - tick))));
}

for (const c of cases) await c.cleanup?.().catch((e) => console.error(`cleanup ${c.name} failed: ${e.message}`));

// Mentions of agents other than the assignee, and whether a mention run of that agent followed.
const mentionRows = await sql`
  select c.id, c.issue_id, c.created_at, c.body, i.assignee_agent_id, c.author_agent_id
  from issue_comments c join issues i on i.id = c.issue_id
  where c.issue_id = any(${allIds}) and c.body like '%agent://%'`;
// Delivered means: a mention_deliveries row (flow-through step 01) says so, or, without that table,
// a mention run of the target on this issue started within two minutes of the comment.
const [{ has_deliveries: hasDeliveries }] = await sql`select to_regclass('public.mention_deliveries') is not null as has_deliveries`;
let mentions = 0;
let lostMentions = 0;
for (const m of mentionRows) {
  for (const match of m.body.matchAll(/agent:\/\/([0-9a-f-]{36})/g)) {
    const target = match[1];
    if (target === m.assignee_agent_id || target === m.author_agent_id) continue;
    mentions += 1;
    const [hit] = hasDeliveries
      ? await sql`select 1 from mention_deliveries d where d.comment_id = ${m.id} and d.agent_id = ${target} and d.status = 'delivered' limit 1`
      : await sql`
        select 1 from heartbeat_runs r
        where r.agent_id = ${target} and r.created_at >= ${m.created_at}
          and r.created_at <= ${m.created_at}::timestamptz + interval '120 seconds'
          and (r.issue_id = ${m.issue_id} or r.context_snapshot->>'issueId' = ${m.issue_id}
               or r.context_snapshot->'paperclipAgentMessage'->>'text' like ${"%" + m.issue_id + "%"})
        limit 1`;
    if (!hit) lostMentions += 1;
  }
}
const [reassigned] = await sql`
  select count(*)::int as n from heartbeat_runs
  where company_id = ${lab.companyId} and created_at >= to_timestamp(${t0 / 1000}) and error_code = 'issue_reassigned'`;
// Per case: runs stopped before their end, and comments a run meant to write but never did.
for (const c of cases) {
  c.cancelledRuns = Object.fromEntries((await sql`
    select coalesce(error_code, 'none') as code, count(*)::int as n from heartbeat_runs
    where company_id = ${lab.companyId} and created_at >= to_timestamp(${t0 / 1000}) and status = 'cancelled'
      and context_snapshot->>'issueId' in ${sql(c.ids)}
    group by 1`).map((r) => [r.code, r.n]));
  c.timedOutRuns = (await sql`
    select count(*)::int as n from heartbeat_runs
    where company_id = ${lab.companyId} and created_at >= to_timestamp(${t0 / 1000}) and status = 'timed_out'
      and context_snapshot->>'issueId' in ${sql(c.ids)}`)[0].n;
  c.missingComments = [];
  for (const text of c.expectComments ?? []) {
    const [hit] = await sql`select 1 from issue_comments where issue_id in ${sql(c.ids)} and body like ${"%" + text + "%"} limit 1`;
    if (!hit) c.missingComments.push(text);
  }
  // Step 09: what the case measures beyond the common numbers (failed app calls, outage DMs).
  if (c.extra) c.extraResult = await c.extra().catch((error) => ({ error: String(error) }));
}
const mentionRunsBound = await sql`
  select count(*)::int as n, count(*) filter (where r.issue_id is not null or r.context_snapshot ? 'issueId')::int as bound
  from heartbeat_runs r where r.company_id = ${lab.companyId} and r.created_at >= to_timestamp(${t0 / 1000})
    and r.context_snapshot->>'wakeReason' = 'mention'`;
await sql.end();

const perCase = cases.map((c) => {
  const states = c.ids.map((id) => state.get(id));
  return {
    case: c.name,
    issues: states.map((s) => `${s.row?.identifier}:${s.row?.status}`),
    deadSeconds: states.reduce((sum, s) => sum + s.dead, 0),
    interventions: states.reduce((sum, s) => sum + s.nudges, 0),
    selfBlocks: states.reduce((sum, s) => sum + s.selfBlocks.size, 0),
    done: states.every((s) => s.row?.status === "done"),
    doneAfterSeconds: states.every((s) => s.doneAt !== null) ? Math.max(...states.map((s) => s.doneAt)) : null,
    dms: states.flatMap((s) => s.dms),
    humanAnswers: states.reduce((sum, s) => sum + s.answers, 0),
    cancelledRuns: c.cancelledRuns,
    missingComments: c.missingComments,
    timedOutRuns: c.timedOutRuns,
    ...(c.extraResult ? { extra: c.extraResult } : {}),
  };
});
const result = {
  label,
  at: new Date(t0).toISOString(),
  seconds: Math.round((Date.now() - t0) / 1000),
  interveneAfter,
  totals: {
    deadMinutes: Number((perCase.reduce((sum, c) => sum + c.deadSeconds, 0) / 60).toFixed(1)),
    interventions: interventions.length,
    mentions,
    lostMentions,
    selfBlocks: perCase.reduce((sum, c) => sum + c.selfBlocks, 0),
    reassignedCancels: reassigned.n,
    missingComments: perCase.reduce((sum, c) => sum + c.missingComments.length, 0),
    timedOutRuns: perCase.reduce((sum, c) => sum + c.timedOutRuns, 0),
    mentionRuns: mentionRunsBound[0].n,
    mentionRunsBoundToIssue: mentionRunsBound[0].bound,
    casesDone: `${perCase.filter((c) => c.done).length}/${perCase.length}`,
  },
  perCase,
  interventions,
};
fs.mkdirSync(path.join(labHome, "results"), { recursive: true });
fs.writeFileSync(path.join(labHome, "results", `durchlauf-${label}-${Date.now()}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
