#!/usr/bin/env node
// Scripted stand-in for the Claude CLI, used only by the webscale lab.
//
// It speaks the same stream-json protocol as `claude -p --output-format stream-json`
// and talks to the real Paperclip API with the run token Paperclip injects, so
// heartbeats, wakes, runs, transcripts and cost events are all real. What the
// agent "does" is read from the task description, which keeps every scenario
// reproducible and free.
//
// Task description directive (one line, JSON after `lab:`):
//   lab: {"Mia": [steps...], "Paul": [steps...], "*": [steps...]}
// The agent runs the step list under its own name (or "*") each time it wakes
// for that task. Steps:
//   {"tool": "Bash", "input": {...}, "output": "text", "isError": false}
//   {"text": "assistant prose"}
//   {"sleepMs": 500}
//   {"comment": "markdown"}
//   {"comment": "markdown", "messageKind": "result" | "problem" | "status"}   a message for the responsible person (G2)
//   {"comment": "markdown", "mention": "AgentName"}   mentions another agent, which wakes it (G2 stage D)
//   {"ifCommentFrom": "AgentName", "then": [steps]}, {"ifNoCommentFrom": "AgentName", "then": [steps]}
//   {"status": "done" | "in_review" | "blocked" | "in_progress"}
//   {"status": "blocked", "unblock": "what the board must do"}   (Paperclip needs a reason; agents may only name themselves as owner)
//   {"learning": "text"}   shares a learning with the partners of the task's project (G3 L2)
//   {"handoff": "AgentName", "status": "todo", "comment": "..."}   (in_review needs a real review path)
//   {"subtasks": [{"title": "...", "assignee": "Name", "description": "..."}]}
//   {"subtasks": [{...}, {"title": "...", "assignee": "Name", "status": "backlog", "afterPrevious": true}]}
//       the second subtask says only in its text that it starts after the first one; on 422 the agent links it
//   {"approval": {"title": "...", "summary": "..."}}
//   {"ask": "question"}   asks the person to confirm (a pending thread interaction)
//   {"question": "prompt", "options": ["A", "B"]}   a question card with options for the person (ask_user_questions)
//   {"question": "prompt", "options": [...], "to": "AgentName"}   the same card addressed to another agent
//   {"subtasks": [...], "blockOnSubtasks": true}   creates the subtasks and blocks this task on them
//   {"document": {"key": "draft", "title": "...", "body": "markdown"}}
//   {"attachment": {"name": "post.png", "contentType": "image/png", "text": "file body"}}
//   {"attachment": {"file": "bericht.pdf", "contentType": "application/pdf"}}   (real bytes from fixtures/)
//   {"workProduct": {"type": "pull_request", "provider": "github", "title": "...", "url": "...", "metadata": {...}}}
//   {"ifNoChildren": [steps]}, {"ifChildrenDone": [steps]}, {"ifApproved": [steps]},
//   {"ifNoApproval": [steps]}
//   {"reportAction": {"outcome": "done"|"failed", "message": "...", "metadata": {...}}}   answers a result action (see onAction)
//   {"fail": "message"}   ends the run with exit code 1, so Paperclip records a failed run
//   {"ifCommentContains": "text", "then": [steps]}   runs once a comment by someone else contains the text
//   {"status": "blocked", "unblock": "...", "unblockOwner": "AgentName" | "board", "onReject": [steps]}
//       names another owner; onReject runs when Paperclip refuses the status change (flow-through step 02)
//   {"blockedBy": ["LAB-12"]} on a status step sets blockedByIssueIds (identifiers or ids)
//   any step with "repeat": true runs again on every wake instead of once per session
//   {"longCommand": {"command": "sleep 20 && echo ok", "runMs": 20000, "output": "ok"}}   a long command
//       (step 08): started as a background job of the task when Paperclip offers that, otherwise run
//       inside the agent's own run as today (the run then waits runMs for the result)
//   {"mcpCall": {"tool": "post_message", "args": {...}, "onError": [steps]}}   calls a tool of an assigned
//       connection through Paperclip's MCP gateway (from --mcp-config); onError runs when the call fails.
//       Skipped when the prompt lists the connection under "## Outages" (step 09): the agent works without it.
// Background jobs (step 08): `"onJobFinished": {"Emil": [steps]}` runs when Paperclip wakes the
// assignee because a background job of the task ended ("## Background job finished" in the prompt).
// Result actions (M5): `lab: {"Emil": [...], "onAction": {"Emil": {"merge": [steps]}}}` runs the
// steps when Paperclip wakes the agent with a "[work-product-action]" prompt, instead of the task steps.
// Mentions (G2 stage D): `lab: {..., "onMention": {"Paul": [steps]}}` runs the steps when a
// mention wakes the agent for that task ("[mention] issue=..." prompt), without a checkout.
// Repairs (step 04): `"onRepair": {"Lena": [steps]}` runs when Paperclip wakes the manager to unstick a task.
// Questions to agents: `"onQuestion": {"Paul": [{"answer": "o1"}]}` runs when the agent is woken on a
// task that is not its own but holds a pending question card addressed to it. Conditions:
// {"ifNoInteractions": [steps]}, {"ifInteractionAnswered": [steps]}.
// Without a directive the agent does a small generic piece of work and closes the task.

import fs from "node:fs";

if (process.argv.includes("--version")) {
  console.log("2.1.286 (Claude Code)");
  process.exit(0);
}
if (process.argv.includes("--help")) {
  console.log("Usage: claude [options]\n  --effort <level>");
  process.exit(0);
}

let prompt = "";
try { prompt = fs.readFileSync(0, "utf8"); } catch { /* no prompt on stdin */ }
// The whole prompt of every run, to check what agents are told (e.g. about partners).
if (process.env.LAB_HOME && process.env.PAPERCLIP_RUN_ID) {
  try {
    fs.mkdirSync(`${process.env.LAB_HOME}/prompts`, { recursive: true });
    fs.writeFileSync(`${process.env.LAB_HOME}/prompts/${process.env.PAPERCLIP_RUN_ID}.txt`, prompt);
  } catch { /* best effort */ }
}
// What the agent process inherits and which Paperclip skill it was given (step 11):
// NODE_ENV, and whether a mounted paperclip SKILL.md carries the hand-off section.
if (process.env.LAB_HOME && process.env.PAPERCLIP_RUN_ID) {
  try {
    const dirs = [];
    for (let i = 0; i < process.argv.length; i++) if (process.argv[i] === "--add-dir") dirs.push(process.argv[i + 1]);
    const skills = [];
    const walk = (dir, depth) => {
      if (depth > 4) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = `${dir}/${entry.name}`;
        if (entry.isDirectory() || entry.isSymbolicLink()) { try { walk(full, depth + 1); } catch { /* not a directory */ } }
        else if (entry.name === "SKILL.md" && full.includes("paperclip")) {
          const text = fs.readFileSync(full, "utf8");
          if (text.includes("# Paperclip Skill")) skills.push({ path: full, handOffSection: text.includes("Hand-offs and the end of every run") });
        }
      }
    };
    for (const dir of dirs) { try { walk(dir, 0); } catch { /* unreadable */ } }
    fs.mkdirSync(`${process.env.LAB_HOME}/envs`, { recursive: true });
    fs.writeFileSync(`${process.env.LAB_HOME}/envs/${process.env.PAPERCLIP_RUN_ID}.json`,
      JSON.stringify({ nodeEnv: process.env.NODE_ENV ?? null, addDirs: dirs, skills }));
  } catch { /* best effort */ }
}
if (process.env.LAB_TRACE_FILE) {
  try {
    fs.appendFileSync(process.env.LAB_TRACE_FILE, JSON.stringify({
      at: new Date().toISOString(), argv: process.argv.slice(2), cwd: process.cwd(),
      runId: process.env.PAPERCLIP_RUN_ID ?? null, taskId: process.env.PAPERCLIP_TASK_ID ?? null, prompt: prompt.slice(0, 300),
    }) + "\n");
  } catch { /* tracing is best effort */ }
}

const env = process.env;
const api = (env.PAPERCLIP_API_URL || "").replace(/\/$/, "");
const key = env.PAPERCLIP_API_KEY || "";
const runId = env.PAPERCLIP_RUN_ID || "";
const agentId = env.PAPERCLIP_AGENT_ID || "";
const companyId = env.PAPERCLIP_COMPANY_ID || "";
const taskId = env.PAPERCLIP_TASK_ID || "";
// `--resume <id>` continues a session like the real CLI: steps that finished in an
// earlier run of the same session are part of its history and are not repeated.
const resumeArg = (() => { const i = process.argv.indexOf("--resume"); return i >= 0 ? process.argv[i + 1] : null; })();
const sessionId = resumeArg || ("1ab00000-0000-4000-8000-" + (runId.replace(/-/g, "").slice(0, 12) || "000000000000"));
const labHomeDir = process.env.LAB_HOME || (process.env.LAB_TRACE_FILE ? process.env.LAB_TRACE_FILE.replace(/\/[^/]*$/, "") : null);
const sessionFile = labHomeDir ? `${labHomeDir}/fake-sessions/${sessionId}.json` : null;
const stepLog = labHomeDir ? `${labHomeDir}/fake-steps.jsonl` : null;
let sessionDone = new Set();
try { if (resumeArg && sessionFile) sessionDone = new Set(JSON.parse(fs.readFileSync(sessionFile, "utf8")).done ?? []); } catch { /* new session */ }
function markStepDone(key) {
  sessionDone.add(key);
  if (!sessionFile) return;
  try {
    fs.mkdirSync(sessionFile.replace(/\/[^/]*$/, ""), { recursive: true });
    fs.writeFileSync(sessionFile, JSON.stringify({ done: [...sessionDone] }));
  } catch { /* best effort */ }
}
function logStep(key, phase) {
  if (!stepLog) return;
  try { fs.appendFileSync(stepLog, JSON.stringify({ at: new Date().toISOString(), runId, sessionId, key, phase }) + "\n"); } catch { /* best effort */ }
}
const model = env.LAB_FAKE_MODEL || "claude-sonnet-4-5";

let toolSeq = 0;
let inputTokens = 0;
let outputTokens = 0;
const emit = (obj) => process.stdout.write(JSON.stringify({ session_id: sessionId, ...obj }) + "\n");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, path, body) {
  const res = await fetch(api + "/api" + path, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      "x-paperclip-run-id": runId,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { ok: res.ok, status: res.status, json };
}

/** One call through the run's assigned-tools gateway, as Claude would make it. */
async function mcpGatewayCall(toolName, args) {
  const i = process.argv.indexOf("--mcp-config");
  if (i < 0) return { ok: false, text: "no --mcp-config" };
  const server = JSON.parse(fs.readFileSync(process.argv[i + 1], "utf8")).mcpServers?.["paperclip-assigned"];
  if (!server) return { ok: false, text: "no assigned tools in this run" };
  let session = null;
  let seq = 0;
  async function rpc(method, params) {
    const res = await fetch(server.url, { method: "POST", headers: { ...server.headers, "content-type": "application/json",
      accept: "application/json, text/event-stream", ...(session ? { "mcp-session-id": session } : {}) },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }) });
    session = res.headers.get("mcp-session-id") ?? session;
    const raw = await res.text();
    const line = raw.split("\n").find((l) => l.startsWith("data:"));
    return JSON.parse(line ? line.slice(5) : raw);
  }
  await rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "fake-claude", version: "1" } });
  const listed = await rpc("tools/list", {});
  const tool = (listed.result?.tools ?? []).find((t) => t.name === toolName || t.name.endsWith(`:${toolName}`) || t.name.endsWith(`:${toolName.replaceAll("_", "-")}`));
  if (!tool) return { ok: false, text: `tool ${toolName} not offered (offered: ${(listed.result?.tools ?? []).map((t) => t.name).join(", ") || JSON.stringify(listed).slice(0, 300)})` };
  const called = await rpc("tools/call", { name: tool.name, arguments: args ?? {} });
  if (called.error) return { ok: false, text: called.error.message, name: tool.name };
  const text = (called.result?.content ?? []).map((c) => c.text ?? "").join("\n");
  return { ok: !called.result?.isError, text, name: tool.name };
}

async function toolUse(name, input, output, isError = false, runMs = 0) {
  const id = `toolu_lab_${++toolSeq}`;
  inputTokens += 900;
  outputTokens += 60;
  emit({ type: "assistant", message: { model, content: [{ type: "tool_use", id, name, input }] } });
  // `"runMs"`: the tool keeps running this long before its result comes back (G1 safe point).
  if (runMs > 0) await sleep(runMs);
  emit({
    type: "user",
    message: { content: [{ type: "tool_result", tool_use_id: id, content: String(output ?? ""), is_error: Boolean(isError) }] },
  });
}

function text(t) {
  inputTokens += 400;
  outputTokens += Math.ceil(t.length / 4);
  emit({ type: "assistant", message: { model, content: [{ type: "text", text: t }] } });
}

async function apiTool(method, path, body) {
  const res = await call(method, path, body);
  const detail = res.ok ? "" : ` ${JSON.stringify(res.json).slice(0, 400)}`;
  toolUse("Bash", { command: `curl -X ${method} $PAPERCLIP_API_URL/api${path}` }, `HTTP ${res.status}${detail}`, !res.ok);
  return res;
}

async function uploadAttachment(issue, a) {
  const form = new FormData();
  const type = a.contentType ?? "text/plain";
  // `file` names a fixture under webscale/lab/fixtures/, so media scenarios upload real bytes.
  const bytes = a.file ? fs.readFileSync(new URL(`./fixtures/${a.file}`, import.meta.url)) : (a.text ?? "lab");
  form.append("file", new Blob([bytes], { type }), a.name ?? a.file ?? "file.txt");
  const res = await fetch(`${api}/api/companies/${companyId}/issues/${issue.id}/attachments`, {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "x-paperclip-run-id": runId },
    body: form,
  });
  toolUse("Bash", { command: `curl -F file=@${a.name ?? "file.txt"} $PAPERCLIP_API_URL/api/companies/.../attachments` }, `HTTP ${res.status}`, !res.ok);
  return res;
}

let agentsByName = null;
async function agentIdByName(name) {
  if (!agentsByName) {
    const res = await call("GET", `/companies/${companyId}/agents`);
    agentsByName = new Map((Array.isArray(res.json) ? res.json : []).map((a) => [a.name.toLowerCase(), a.id]));
  }
  return agentsByName.get(String(name).toLowerCase()) ?? null;
}

async function children(issue) {
  const res = await call("GET", `/companies/${companyId}/issues?parentIds=${issue.id}&view=rows`);
  const list = Array.isArray(res.json) ? res.json : res.json?.items ?? res.json?.issues ?? [];
  return list.filter((c) => c.parentId === issue.id);
}

async function commentsFrom(issue, name) {
  const id = await agentIdByName(name);
  const res = await call("GET", `/issues/${issue.id}/comments`);
  const list = Array.isArray(res.json) ? res.json : res.json?.items ?? res.json?.comments ?? [];
  return list.filter((c) => id && c.authorAgentId === id);
}

async function commentsContaining(issue, needle) {
  const res = await call("GET", `/issues/${issue.id}/comments`);
  const list = Array.isArray(res.json) ? res.json : res.json?.items ?? res.json?.comments ?? [];
  return list.filter((c) => c.authorAgentId !== agentId && String(c.body ?? "").includes(needle));
}

async function interactionsOf(issue) {
  const res = await call("GET", `/issues/${issue.id}/interactions`);
  return Array.isArray(res.json) ? res.json : res.json?.items ?? [];
}

async function linkedApprovals(issue) {
  const res = await call("GET", `/issues/${issue.id}/approvals`);
  return Array.isArray(res.json) ? res.json : [];
}

async function runSteps(steps, issue, scope = "main") {
  for (const [index, step] of steps.entries()) {
    const stepKey = `${issue?.id ?? "none"}:${scope}:${index}`;
    if (sessionDone.has(stepKey)) continue;
    logStep(stepKey, "start");
    if (step.sleepMs) await sleep(Number(step.sleepMs));
    if (step.fail) {
      process.stderr.write(`${step.fail}\n`);
      process.exit(1);
    }
    if (step.text) text(step.text);
    if (step.longCommand) {
      const job = step.longCommand;
      const res = await apiTool("POST", `/issues/${issue.id}/background-jobs`, { command: job.command });
      if (res.status === 404) {
        await toolUse("Bash", { command: job.command }, job.output ?? "ok", false, Number(job.runMs ?? 0));
      } else if (res.ok) {
        text("The command runs as a background job; I will be woken when it ends.");
        markStepDone(stepKey);
        return "yielded";
      }
    }
    if (step.mcpCall) {
      const call = step.mcpCall;
      if (/^## Outages$/m.test(prompt) && prompt.includes(call.connection ?? call.tool)) {
        text(`${call.connection ?? call.tool} is down; I continue without it.`);
      } else {
        const result = await mcpGatewayCall(call.tool, call.args);
        await toolUse(`mcp__paperclip-assigned__${result.name ?? call.tool}`, call.args ?? {}, result.text, !result.ok);
        if (!result.ok && Array.isArray(call.onError)) {
          const outcome = await runSteps(call.onError, issue, `${scope}:${index}:onError`);
          if (outcome) return outcome;
        }
      }
    }
    if (step.tool) {
      await sleep(Number(step.delayMs ?? 150));
      logStep(stepKey, "tool");
      await toolUse(step.tool, step.input ?? {}, step.output ?? "ok", step.isError, Number(step.runMs ?? 0));
    }
    // With a comment, the file is uploaded first and linked in it, as agents do.
    let attachmentLink = "";
    if (step.attachment && step.comment && !step.status && !step.handoff) {
      const res = await uploadAttachment(issue, step.attachment);
      const id = (await res.json().catch(() => null))?.id;
      const name = step.attachment.name ?? step.attachment.file ?? "file";
      if (id) attachmentLink = `\n\n${String(step.attachment.contentType ?? "").startsWith("image/") ? "!" : ""}[${name}](/api/attachments/${id}/content)`;
    }
    if (step.comment && !step.status && !step.handoff) {
      const mentioned = step.mention ? await agentIdByName(step.mention) : null;
      // `"forward": {...}` adds a `lab:` line for the agent that reads this comment (G3 partner runs).
      const forward = step.forward ? `\n\nlab: ${JSON.stringify(step.forward)}` : "";
      const body = (mentioned ? `[@${step.mention}](agent://${mentioned}) ${step.comment}` : step.comment) + attachmentLink + forward;
      await apiTool("POST", `/issues/${issue.id}/comments`, { body, ...(step.messageKind ? { messageKind: step.messageKind } : {}) });
    }
    if (step.subtasks) {
      const created = [];
      let previous = null;
      for (const sub of step.subtasks) {
        const assigneeAgentId = sub.assignee ? await agentIdByName(sub.assignee) : null;
        // `afterPrevious` writes the wait only as text, as agents often do ("Startet nach WEB-26").
        const wait = sub.afterPrevious && previous?.identifier ? `Startet nach ${previous.identifier}.` : "";
        const body = {
          title: sub.title,
          description: [sub.description ?? "", wait].filter(Boolean).join("\n\n"),
          parentId: issue.id,
          status: sub.status ?? "todo",
          assigneeAgentId,
        };
        let res = await apiTool("POST", `/companies/${companyId}/issues`, body);
        // Like a real agent, follow Paperclip's answer and link what the text waits for.
        const refs = res.json?.details?.references ?? res.json?.references;
        if (res.status === 422 && Array.isArray(refs)) {
          res = await apiTool("POST", `/companies/${companyId}/issues`, { ...body, blockedByIssueIds: refs.map((ref) => ref.id) });
        }
        if (res.json?.id) {
          created.push(res.json.id);
          previous = res.json;
        }
      }
      if (step.blockOnSubtasks && created.length > 0) {
        await apiTool("PATCH", `/issues/${issue.id}`, { status: "blocked", blockedByIssueIds: created, comment: step.blockComment ?? "Waiting for the subtasks." });
      }
    }
    if (step.ask) {
      await apiTool("POST", `/issues/${issue.id}/interactions`, {
        kind: "request_confirmation",
        payload: { version: 1, prompt: step.ask },
      });
    }
    if (step.question) {
      const addresseeAgentId = step.to ? await agentIdByName(step.to) : null;
      await apiTool("POST", `/issues/${issue.id}/interactions`, {
        kind: "ask_user_questions",
        ...(addresseeAgentId ? { addresseeAgentId, continuationPolicy: "wake_assignee" } : {}),
        payload: {
          version: 1,
          questions: [{
            id: "q1", prompt: step.question, selectionMode: "single", required: true,
            options: (step.options ?? ["Yes", "No"]).map((label, i) => ({ id: `o${i + 1}`, label })),
          }],
        },
      });
    }
    if (step.approval) {
      await apiTool("POST", `/companies/${companyId}/approvals`, {
        type: "request_board_approval",
        requestedByAgentId: agentId,
        issueIds: [issue.id],
        payload: { title: step.approval.title, summary: step.approval.summary ?? "", recommendedAction: step.approval.recommendedAction ?? "Approve" },
      });
    }
    if (step.document) {
      const d = step.document;
      await apiTool("PUT", `/issues/${issue.id}/documents/${d.key}`, { title: d.title ?? d.key, format: "markdown", body: d.body ?? "" });
    }
    if (step.attachment && !attachmentLink) {
      await uploadAttachment(issue, step.attachment);
    }
    if (step.learning) {
      await apiTool("POST", `/companies/${issue.companyId}/projects/${issue.projectId}/federation/learnings`, { text: step.learning });
    }
    if (step.workProduct) {
      await apiTool("POST", `/issues/${issue.id}/work-products`, { status: "active", ...step.workProduct });
    }
    if (step.handoff) {
      const target = await agentIdByName(step.handoff);
      await apiTool("PATCH", `/issues/${issue.id}`, {
        assigneeAgentId: target,
        status: step.status ?? "todo",
        comment: step.comment ?? `Handing over to ${step.handoff}.`,
      });
    } else if (step.status) {
      const owner = !step.unblockOwner ? { agentId }
        : step.unblockOwner === "board" ? "board"
        : { agentId: await agentIdByName(step.unblockOwner) };
      const blockedByIssueIds = step.blockedBy
        ? await Promise.all(step.blockedBy.map(async (ref) => (await call("GET", `/issues/${ref}`)).json?.id ?? ref))
        : undefined;
      const res = await apiTool("PATCH", `/issues/${issue.id}`, {
        status: step.status,
        ...(step.comment ? { comment: step.comment } : {}),
        ...(step.unblock ? { unblockDescriptor: { owner, action: step.unblock } } : {}),
        ...(blockedByIssueIds ? { blockedByIssueIds } : {}),
      });
      if (!res.ok && step.onReject) await runSteps(step.onReject, issue, `${scope}:reject${index}`);
    }
    if (step.reportAction && actionContext) await reportAction(step.reportAction);
    if (step.ifNoChildren && (await children(issue)).length === 0) await runSteps(step.ifNoChildren, issue, `${scope}:nokids${index}`);
    if (step.ifChildrenDone) {
      const kids = await children(issue);
      if (kids.length > 0 && kids.every((k) => k.status === "done" || k.status === "cancelled")) await runSteps(step.ifChildrenDone, issue, `${scope}:kidsdone${index}`);
    }
    if (step.ifCommentFrom && (await commentsFrom(issue, step.ifCommentFrom)).length > 0) await runSteps(step.then ?? [], issue, `${scope}:if${index}`);
    if (step.ifNoCommentFrom && (await commentsFrom(issue, step.ifNoCommentFrom)).length === 0) await runSteps(step.then ?? [], issue, `${scope}:ifno${index}`);
    if (step.ifNoInteractions && (await interactionsOf(issue)).length === 0) await runSteps(step.ifNoInteractions, issue, `${scope}:noix${index}`);
    if (step.ifInteractionAnswered && (await interactionsOf(issue)).some((i) => i.status === "answered")) await runSteps(step.ifInteractionAnswered, issue, `${scope}:ixdone${index}`);
    if (step.answer) {
      const open = (await interactionsOf(issue)).find((i) => i.status === "pending" && i.addresseeAgentId === agentId);
      const questionId = open?.payload?.questions?.[0]?.id;
      if (open && questionId) await apiTool("POST", `/issues/${issue.id}/interactions/${open.id}/respond`, { answers: [{ questionId, optionIds: [step.answer] }] });
    }
    if (step.ifCommentContains && (await commentsContaining(issue, step.ifCommentContains)).length > 0) await runSteps(step.then ?? [], issue, `${scope}:has${index}`);
    if (step.ifNoApproval && (await linkedApprovals(issue)).length === 0) await runSteps(step.ifNoApproval, issue, `${scope}:noappr${index}`);
    if (step.ifApproved && (await linkedApprovals(issue)).some((a) => a.status === "approved")) await runSteps(step.ifApproved, issue, `${scope}:appr${index}`);
    // A step that only holds conditions stays open: its condition may hold on a
    // later wake of the same session. Its nested steps keep their own scopes.
    const conditionOnly = Object.keys(step).every((key) => key.startsWith("if") || key === "then");
    // `"repeat": true` runs the step on every wake (loop scenarios, G3).
    if (conditionOnly || step.repeat) continue;
    logStep(stepKey, "done");
    markStepDone(stepKey);
  }
}

const DEFAULT_STEPS = [
  { text: "Reading the task and planning the work." },
  { tool: "Read", input: { file_path: "brief.md" }, output: "Brief: write a short summary." },
  { tool: "Bash", input: { command: "pnpm test" }, output: "Test Files  3 passed (3)\n     Tests  12 passed (12)" },
  { status: "done", comment: "Done. Summary written and checked." },
];

function parseSpec(description) {
  const line = String(description ?? "").split("\n").find((l) => l.trim().startsWith("lab:"));
  if (!line) return null;
  try { return JSON.parse(line.trim().slice(4)); } catch { return null; }
}

let actionContext = null;

async function reportAction(r) {
  const current = await call("GET", `/issues/${actionContext.issueId}/work-products`);
  const product = (Array.isArray(current.json) ? current.json : []).find((p) => p.id === actionContext.workProductId);
  const metadata = {
    ...(product?.metadata ?? {}),
    ...(r.metadata ?? {}),
    pendingAction: null,
    lastAction: { key: actionContext.action, outcome: r.outcome ?? "done", message: r.message ?? null, at: new Date().toISOString() },
  };
  await apiTool("PATCH", `/work-products/${actionContext.workProductId}`, { metadata });
}

function parseDirective(description, myName) {
  const line = String(description ?? "").split("\n").find((l) => l.trim().startsWith("lab:"));
  if (!line) return DEFAULT_STEPS;
  try {
    const spec = JSON.parse(line.trim().slice(4));
    return spec[myName] ?? spec["*"] ?? [];
  } catch {
    return DEFAULT_STEPS;
  }
}

async function main() {
  emit({ type: "system", subtype: "init", model, tools: ["Bash", "Read", "Edit", "Write"], mcp_servers: [] });
  // Paperclip's harness check before an agent goes live.
  if (/respond with hello/i.test(prompt) && !process.env.PAPERCLIP_TASK_ID) {
    text("hello");
    return finish(false, "hello");
  }
  if (!api || !key) {
    text("No Paperclip API available; nothing to do.");
    return finish(false);
  }
  const me = await call("GET", "/agents/me");
  const myName = me.json?.name ?? "";
  const actionMatch = /\[work-product-action\] issue=(\S+) workProduct=(\S+) action=(\S+)/.exec(prompt);
  if (actionMatch) {
    actionContext = { issueId: actionMatch[1], workProductId: actionMatch[2], action: actionMatch[3] };
    const target = (await call("GET", `/issues/${actionContext.issueId}`)).json;
    const steps = parseSpec(target?.description)?.onAction?.[myName]?.[actionContext.action];
    if (!steps) {
      text(`I was asked to ${actionContext.action}, but I do not know how.`);
      await reportAction({ outcome: "failed", message: `${myName} does not know how to ${actionContext.action}.` });
      return finish(false);
    }
    // Own scope per run: a resumed session already holds the task's own steps
    // under "main", and a repeated request must run its steps again.
    await runSteps(steps, target, `action:${actionContext.action}:${runId}`);
    return finish(false);
  }
  const mentionMatch = /^\[mention\] issue=(\S+)/m.exec(prompt);
  if (mentionMatch) {
    const target = (await call("GET", `/issues/${mentionMatch[1]}`)).json;
    const steps = parseSpec(target?.description)?.onMention?.[myName];
    if (!steps) {
      text(`I was mentioned in ${target?.identifier ?? mentionMatch[1]}, but have nothing to add.`);
      return finish(false);
    }
    await runSteps(steps, target, "mention");
    return finish(false);
  }
  // A waiting agent told that its blocker is stuck keeps waiting instead of spending its task steps.
  if (taskId && /^## Stalled dependency$/m.test(prompt)) {
    text("My blocker is stuck; I keep waiting for it.");
    return finish(false);
  }
  // Step 08: a background job of the task ended; the assignee continues from its result.
  if (taskId && /^## Background job finished$/m.test(prompt)) {
    const target = (await call("GET", `/issues/${taskId}`)).json;
    const steps = parseSpec(target?.description)?.onJobFinished?.[myName];
    if (!steps) {
      text(`A background job of ${target?.identifier ?? taskId} ended, but I do not know what to do next.`);
      return finish(false);
    }
    await runSteps(steps, target, `job:${runId}`);
    return finish(false);
  }
  // Flow-through step 04: Paperclip asks the assignee's manager to give a stuck task a next actor.
  // `"onRepair": {"Lena": [steps]}` runs when the wake carries a nextActorRepair mandate.
  if (taskId && /^## Task without next actor$/m.test(prompt)) {
    const target = (await call("GET", `/issues/${taskId}`)).json;
    const steps = parseSpec(target?.description)?.onRepair?.[myName];
    if (!steps) {
      text(`I was asked to unstick ${target?.identifier ?? taskId}, but I do not know how.`);
      return finish(false);
    }
    await runSteps(steps, target, `repair:${runId}`);
    return finish(false);
  }
  let issueId = taskId;
  if (!issueId) {
    const inbox = await call("GET", "/agents/me/inbox-lite");
    const items = Array.isArray(inbox.json) ? inbox.json : inbox.json?.items ?? [];
    issueId = items.find((i) => ["todo", "in_progress", "in_review"].includes(i.status))?.id ?? "";
  }
  if (!issueId) {
    text("Inbox is empty.");
    return finish(false);
  }
  const issueRes = await call("GET", `/issues/${issueId}`);
  const issue = issueRes.json;
  if (!issueRes.ok || !issue) {
    text(`Could not read task ${issueId} (HTTP ${issueRes.status}).`);
    return finish(true);
  }
  if (issue.assigneeAgentId !== me.json?.id) {
    const addressed = (await interactionsOf(issue)).some((i) => i.status === "pending" && i.addresseeAgentId === me.json?.id);
    const steps = addressed ? parseSpec(issue.description)?.onQuestion?.[myName] : null;
    if (steps) {
      await runSteps(steps, issue, "question");
      return finish(false);
    }
  }
  // The agent named as the owner of a block acts on a task it does not own.
  const blockOwner = issue.unblockDescriptor?.owner;
  if (issue.status === "blocked" && issue.assigneeAgentId !== me.json?.id && blockOwner?.agentId === me.json?.id) {
    await runSteps(parseDirective(issue.description, myName), issue);
    return finish(false);
  }
  if (["done", "cancelled"].includes(issue.status) || issue.assigneeAgentId !== me.json?.id) {
    text(`Task ${issue.identifier ?? issueId} is not mine to work on right now.`);
    return finish(false);
  }
  const checkout = await call("POST", `/issues/${issueId}/checkout`, {
    agentId: me.json.id,
    expectedStatuses: ["todo", "backlog", "blocked", "in_review", "in_progress"],
  });
  toolUse("Bash", { command: `curl -X POST $PAPERCLIP_API_URL/api/issues/${issue.identifier ?? issueId}/checkout` }, `HTTP ${checkout.status}`, !checkout.ok);
  if (!checkout.ok && checkout.status === 409) return finish(false);
  // A task made by the server (G3 partner conversation) carries no directive in
  // its description; the newest comment with a `lab:` line stands in for it.
  let directiveSource = issue.description;
  if (!parseSpec(directiveSource)) {
    const res = await call("GET", `/issues/${issue.id}/comments`);
    const list = Array.isArray(res.json) ? res.json : res.json?.items ?? res.json?.comments ?? [];
    const withDirective = list.filter((c) => c.authorAgentId !== me.json?.id && parseSpec(c.body))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
    if (withDirective) directiveSource = withDirective.body;
  }
  await runSteps(parseDirective(directiveSource, myName), issue);
  return finish(false);
}

function finish(isError, resultText) {
  const cost = Number(((inputTokens * 3 + outputTokens * 15) / 1_000_000).toFixed(6));
  emit({
    type: "result",
    subtype: isError ? "error_during_execution" : "success",
    is_error: isError,
    result: resultText ?? (isError ? "failed" : "finished"),
    total_cost_usd: cost,
    usage: { input_tokens: inputTokens, cache_read_input_tokens: 0, output_tokens: outputTokens },
  });
  process.exit(0);
}

main().catch((err) => {
  text(`Lab agent crashed: ${err?.message ?? err}`);
  finish(true);
});
