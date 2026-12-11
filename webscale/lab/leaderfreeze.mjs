#!/usr/bin/env node
// A leader agent freezes and resumes a report (G1 stage C).
//   node webscale/lab/leaderfreeze.mjs [--leader Lena] [--report Paul] [--peer Sara]
// As the board, creates one API key each for leader, report and peer. Then:
//   1. report pauses peer            -> must be refused (403)
//   2. report pauses leader          -> must be refused (403)
//   3. leader pauses report, no reason -> must be refused (400)
//   4. leader pauses report mid-task with a reason -> 200, task freezes
//   5. report resumes itself         -> must be refused
//   6. leader resumes report         -> 200, task finishes in its session
//   7. board pauses report; report and leader resume -> 403 each; board resumes -> 200
// Revokes the keys at the end. Prints one JSON line.

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const names = { leader: opt("leader", "Lena"), report: opt("report", "Paul"), peer: opt("peer", "Sara") };
const stepLog = path.join(labHome, "fake-steps.jsonl");

async function call(method, p, body, token) {
  const headers = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(lab.url + "/api" + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}
async function api(method, p, body) {
  const r = await call(method, p, body);
  if (r.status >= 400) throw new Error(`${method} ${p} -> ${r.status} ${JSON.stringify(r.json).slice(0, 300)}`);
  return r.json;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const steps = (issueId) => {
  if (!fs.existsSync(stepLog)) return [];
  return fs.readFileSync(stepLog, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.key.startsWith(`${issueId}:`));
};

const agents = await api("GET", `/companies/${lab.companyId}/agents`);
const byRole = Object.fromEntries(Object.entries(names).map(([role, name]) => [role, agents.find((a) => a.name === name)]));
const keys = {};
for (const [role, agent] of Object.entries(byRole)) {
  keys[role] = await api("POST", `/agents/${agent.id}/keys`, { name: `leaderfreeze-${role}` });
}
const tokenOf = (role) => keys[role].token ?? keys[role].key ?? keys[role].apiKey;

const result = { leader: names.leader, report: names.report, peer: names.peer, checks: {} };
try {
  result.checks.reportPausesPeer = (await call("POST", `/agents/${byRole.peer.id}/pause`, { reason: "test" }, tokenOf("report"))).status;
  result.checks.reportPausesLeader = (await call("POST", `/agents/${byRole.leader.id}/pause`, { reason: "test" }, tokenOf("report"))).status;
  result.checks.leaderPausesWithoutReason = (await call("POST", `/agents/${byRole.report.id}/pause`, {}, tokenOf("leader"))).status;

  const work = [{ text: "Lange Aufgabe, sechs Schritte." }];
  for (let i = 1; i <= 6; i++) work.push({ tool: "Bash", input: { command: `step ${i}` }, output: `step ${i} ok`, sleepMs: 3000 });
  work.push({ status: "done", comment: "Alle sechs Schritte erledigt." });
  const tag = Date.now().toString(36).slice(-5);
  const issue = await api("POST", `/companies/${lab.companyId}/issues`, {
    title: `Leitung friert ein (${tag})`,
    description: `Laborszenario Leitung.\n\nlab: ${JSON.stringify({ [names.report]: work })}`,
    status: "todo", assigneeAgentId: byRole.report.id,
  });
  result.task = issue.identifier;
  const t0 = Date.now();
  while (Date.now() - t0 < 60000 && !steps(issue.id).some((e) => e.phase === "start" && e.key.endsWith(":main:3"))) await sleep(300);

  const reason = "Richtung falsch, bitte warten bis die Vorgabe geklärt ist.";
  const pause = await call("POST", `/agents/${byRole.report.id}/pause`, { reason }, tokenOf("leader"));
  result.checks.leaderPausesReport = pause.status;
  await sleep(2000);
  const afterPause = await api("GET", `/agents/${byRole.report.id}`);
  result.reportStatusAfterPause = afterPause.status;
  const runsAfterPause = await api("GET", `/issues/${issue.id}/runs`).catch(() => []);
  result.runStatusesAfterPause = (Array.isArray(runsAfterPause) ? runsAfterPause : []).map((r) => r.status);

  result.checks.reportResumesItself = (await call("POST", `/agents/${byRole.report.id}/resume`, {}, tokenOf("report"))).status;
  result.checks.peerResumesReport = (await call("POST", `/agents/${byRole.report.id}/resume`, {}, tokenOf("peer"))).status;

  await sleep(3000);
  const tResume = Date.now();
  const resume = await call("POST", `/agents/${byRole.report.id}/resume`, {}, tokenOf("leader"));
  result.checks.leaderResumesReport = resume.status;
  let current = issue;
  while (Date.now() - tResume < 120000) {
    current = await api("GET", `/issues/${issue.id}`);
    if (current.status === "done") break;
    await sleep(1000);
  }
  result.done = current.status === "done";
  result.secondsResumeToDone = result.done ? (Date.now() - tResume) / 1000 : null;
  const log = steps(issue.id);
  result.sessions = [...new Set(log.map((e) => e.sessionId))].length;
  const count = {};
  for (const e of log) if (e.phase === "start") count[e.key] = (count[e.key] ?? 0) + 1;
  result.repeatedSteps = Object.entries(count).filter(([, n]) => n > 1).map(([k, n]) => `${k.split(":").pop()}x${n}`);
  result.finalStatus = current.status;

  const activity = await api("GET", `/companies/${lab.companyId}/activity?entityType=agent&entityId=${byRole.report.id}`).catch(() => []);
  const list = Array.isArray(activity) ? activity : (activity?.items ?? []);
  const paused = list.find((a) => a.action === "agent.paused");
  // A pause by the board stays with people.
  await api("POST", `/agents/${byRole.report.id}/pause`, {});
  result.checks.reportResumesBoardPause = (await call("POST", `/agents/${byRole.report.id}/resume`, {}, tokenOf("report"))).status;
  result.checks.leaderResumesBoardPause = (await call("POST", `/agents/${byRole.report.id}/resume`, {}, tokenOf("leader"))).status;
  result.checks.boardResumes = (await call("POST", `/agents/${byRole.report.id}/resume`, {})).status;
  result.pauseActivity = paused ? { actorType: paused.actorType, actorIsLeader: paused.actorId === byRole.leader.id, reason: paused.details?.reason ?? null } : null;
} finally {
  for (const [role, agent] of Object.entries(byRole)) {
    if (keys[role]?.id) await call("DELETE", `/agents/${agent.id}/keys/${keys[role].id}`).catch(() => null);
  }
}
const expect = { reportPausesPeer: 403, reportPausesLeader: 403, leaderPausesWithoutReason: 400, leaderPausesReport: 200, reportResumesItself: 403, peerResumesReport: 403, leaderResumesReport: 200, reportResumesBoardPause: 403, leaderResumesBoardPause: 403, boardResumes: 200 };
result.allChecksAsExpected = Object.entries(expect).every(([k, v]) => result.checks[k] === v) && result.done === true;
console.log(JSON.stringify(result));
