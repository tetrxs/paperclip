import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../domain/policy.js";
import { MENTION_NOTICE_MARKER, MENTION_PROMPT_HEADER_PREFIX } from "../domain/prompt.js";
import type { MentionAgent, MentionComment, MentionWakePorts, NewMentionDelivery } from "./ports.js";
import { createMentionWake } from "./use-cases.js";

const companyId = "c0000000-0000-4000-8000-000000000000";
const issueId = "a0000000-0000-4000-8000-000000000000";
const ids = {
  emil: "e0000000-0000-4000-8000-000000000001",
  sven: "e0000000-0000-4000-8000-000000000002",
  paula: "e0000000-0000-4000-8000-000000000003",
  rita: "e0000000-0000-4000-8000-000000000004",
  lena: "e0000000-0000-4000-8000-000000000005",
};

type Row = NewMentionDelivery & { id: string; runId: string | null; detail?: string };

let agents: MentionAgent[];
let comments: Map<string, MentionComment>;
let rows: Row[];
let issueStatus: string;
let runningRuns: Set<string>;
let wakes: Array<{ agentId: string; prompt: string; issueId: string | null; deliveryIds: string[] }>;
let notices: string[];
let logs: Array<{ level: string; message: string }>;
let denied: Set<string>;
let failNextWake: boolean;
let holdNextWake: boolean;
let seq: number;
let wake: ReturnType<typeof createMentionWake>;

function ports(): MentionWakePorts {
  const runOwner = new Map<string, string>();
  return {
    readComment: async (id) => comments.get(id) ?? null,
    readIssue: async (id) => (id === issueId
      ? { id, companyId, identifier: "WEB-7", title: "Build the plugin", status: issueStatus, assigneeAgentId: ids.emil }
      : null),
    listAgents: async () => agents,
    mentionDenied: async ({ targetAgentId }) => (denied.has(targetAgentId) ? "canReceiveMentionsFromAgents" : null),
    listBusyAgents: async () => new Set([...runningRuns].map((runId) => runOwner.get(runId)!).filter(Boolean)),
    // Newest first, after the last comment by a person.
    listExchangeRows: async () => {
      const lastHuman = [...comments.values()].filter((c) => c.authorUserId).map((c) => Number(c.id.slice(-12))).at(-1) ?? 0;
      return rows.filter((row) => !row.commentId || Number(row.commentId.slice(-12)) > lastHuman).slice().reverse();
    },
    recordDeliveries: async (newRows) => newRows.map((row) => {
      const id = `r${rows.length + 1}`;
      rows.push({ ...row, id, runId: null });
      return id;
    }),
    markDelivered: async (deliveryIds, runId) => {
      for (const row of rows) if (deliveryIds.includes(row.id)) Object.assign(row, { status: "delivered", runId });
    },
    markFailed: async (deliveryIds, detail) => {
      for (const row of rows) if (deliveryIds.includes(row.id)) Object.assign(row, { status: "failed", detail });
    },
    listDeferred: async (_issueId, agentId) => rows
      .filter((row) => row.agentId === agentId && row.status === "deferred" && row.reason !== "loop_escalation")
      .map((row) => ({ id: row.id, commentId: row.commentId })),
    findDeliveryByRun: async (runId) => {
      const row = rows.find((candidate) => candidate.runId === runId);
      return row ? { companyId, issueId: row.issueId, agentId: row.agentId } : null;
    },
    wakeAgent: async (input) => {
      wakes.push(input);
      if (failNextWake) {
        failNextWake = false;
        throw new Error("busy");
      }
      if (holdNextWake) {
        holdNextWake = false;
        return null;
      }
      const runId = `run-${wakes.length}`;
      runOwner.set(runId, input.agentId);
      runningRuns.add(runId);
      return runId;
    },
    writeNotice: async ({ body }) => { notices.push(body); },
    log: (level, message) => { logs.push({ level, message }); },
  };
}

async function post(body: string, author: { agentId?: string; userId?: string } = { userId: "user-1" }) {
  seq += 1;
  const id = `d0000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
  comments.set(id, { id, issueId, body, authorAgentId: author.agentId ?? null, authorUserId: author.userId ?? null });
  await wake.onCommentCreated({ companyId, issueId, commentId: id, actorType: author.agentId ? "agent" : "user", actorId: author.agentId ?? author.userId });
}

async function finishRun(runId: string) {
  runningRuns.delete(runId);
  await wake.onRunEnded({ runId });
}

const woken = () => wakes.map((entry) => entry.agentId);

beforeEach(() => {
  agents = [
    { id: ids.emil, name: "Emil", status: "idle", reportsTo: ids.lena },
    { id: ids.sven, name: "Sven", status: "idle", reportsTo: ids.lena },
    { id: ids.paula, name: "Paula", status: "running", reportsTo: ids.lena },
    { id: ids.rita, name: "Rita", status: "paused", reportsTo: ids.lena },
    { id: ids.lena, name: "Lena", status: "idle", reportsTo: null },
  ];
  comments = new Map();
  rows = [];
  issueStatus = "in_progress";
  runningRuns = new Set();
  wakes = [];
  notices = [];
  logs = [];
  denied = new Set();
  failNextWake = false;
  holdNextWake = false;
  seq = 0;
  wake = createMentionWake(ports());
});

describe("mention wake on a new comment", () => {
  it("wakes a mentioned agent with a prompt about the issue, bound to the issue", async () => {
    await post("@Sven please take a look", { agentId: ids.emil });
    expect(woken()).toEqual([ids.sven]);
    expect(wakes[0].prompt.startsWith(`${MENTION_PROMPT_HEADER_PREFIX}${issueId}`)).toBe(true);
    expect(wakes[0].prompt).toContain('Emil mentioned you in WEB-7 "Build the plugin"');
    expect(wakes[0].issueId).toBe(issueId);
    expect(rows[0]).toMatchObject({ agentId: ids.sven, status: "delivered", runId: "run-1" });
  });

  it("counts a wake that Paperclip holds behind the current issue run as delivered", async () => {
    holdNextWake = true;
    await post("@Sven please take a look", { agentId: ids.emil });
    expect(rows[0]).toMatchObject({ agentId: ids.sven, status: "delivered", runId: null });
    expect(notices).toEqual([]);
  });

  it("does not bind the run to a closed issue", async () => {
    issueStatus = "done";
    await post("@Sven one more thing");
    expect(wakes[0].issueId).toBeNull();
  });

  it("wakes every mentioned agent once, in order", async () => {
    await post(`@Sven and [@Paula](agent://${ids.paula}), both please. Again @Sven.`);
    expect(woken()).toEqual([ids.sven, ids.paula]);
  });

  it("leaves the assignee to Paperclip and never wakes the author", async () => {
    await post("@Emil and @Sven", { agentId: ids.sven });
    expect(woken()).toEqual([]);
    expect(rows).toEqual([]);
  });

  it("delivers a second mention after the agent's current mention run instead of dropping it (WEB-90)", async () => {
    await post("@Sven please check the numbers", { agentId: ids.emil });
    await post("@Sven you can review now", { agentId: ids.paula });
    expect(woken()).toEqual([ids.sven]);
    expect(rows[1]).toMatchObject({ status: "deferred", reason: "deferred" });
    await post("@Sven and the chart, please", { userId: "user-1" });
    expect(woken()).toEqual([ids.sven]);

    await finishRun("run-1");
    expect(woken()).toEqual([ids.sven, ids.sven]);
    expect(wakes[1].prompt).toContain("mentioned you 2 times");
    expect(wakes[1].prompt).toContain("you can review now");
    expect(wakes[1].prompt).toContain("and the chart");
    expect(rows.filter((row) => row.status === "delivered" && row.runId === "run-2")).toHaveLength(2);
  });

  it("wakes the agent again at once after its run ended, without a cooldown", async () => {
    await post("@Sven first", { agentId: ids.emil });
    await finishRun("run-1");
    await post("@Sven second", { agentId: ids.emil });
    expect(woken()).toEqual([ids.sven, ids.sven]);
  });

  it("leaves a visible notice for a paused agent and for denied mentions", async () => {
    denied.add(ids.sven);
    await post("@Rita and @Sven", { agentId: ids.paula });
    expect(woken()).toEqual([]);
    expect(notices).toHaveLength(2);
    expect(notices[0]).toContain("Rita is paused");
    expect(notices[1]).toContain("Sven may not be woken");
    expect(rows.map((row) => row.status)).toEqual(["skipped", "denied"]);
  });

  it("does not wake anyone for code, e-mail or word parts", async () => {
    await post("`@Sven` team@Paula.de @Svenja");
    expect(woken()).toEqual([]);
  });

  it("stops agents waking each other after too many exchanges and asks the assignee's manager once", async () => {
    for (let round = 0; round < DEFAULT_LIMITS.maxAgentExchanges; round += 1) {
      await post(round % 2 ? "@Sven back" : "@Paula over", { agentId: round % 2 ? ids.paula : ids.sven });
      runningRuns.clear();
    }
    expect(wakes).toHaveLength(DEFAULT_LIMITS.maxAgentExchanges);
    await post("@Sven again", { agentId: ids.paula });
    await post("@Paula again", { agentId: ids.sven });
    expect(woken().slice(DEFAULT_LIMITS.maxAgentExchanges)).toEqual([ids.lena]);
    expect(wakes.at(-1)!.prompt).toContain("You are the manager of its assignee");
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("Lena was asked to decide");
  });

  it("lets agents talk again after a person comments", async () => {
    for (let round = 0; round <= DEFAULT_LIMITS.maxAgentExchanges; round += 1) {
      await post(round % 2 ? "@Sven back" : "@Paula over", { agentId: round % 2 ? ids.paula : ids.sven });
      runningRuns.clear();
    }
    const before = wakes.length;
    await post("Carry on.", { userId: "user-1" });
    await post("@Sven over", { agentId: ids.paula });
    expect(wakes.length).toBe(before + 1);
  });

  it("never reacts to its own notices", async () => {
    await post(`${MENTION_NOTICE_MARKER} @Sven`);
    expect(woken()).toEqual([]);
  });

  it("keeps going when one wake fails and says so in the issue", async () => {
    failNextWake = true;
    await post("@Sven and @Paula");
    expect(woken()).toEqual([ids.sven, ids.paula]);
    expect(rows.map((row) => row.status)).toEqual(["failed", "delivered"]);
    expect(notices[0]).toContain("Sven could not be woken");
    expect(logs.some((entry) => entry.level === "warn" && entry.message === "mention wake not delivered")).toBe(true);
  });

  it("ignores events without a comment, with an unknown comment, or for another issue", async () => {
    await wake.onCommentCreated({ companyId, issueId, commentId: null });
    await wake.onCommentCreated({ companyId, issueId, commentId: "missing" });
    comments.set("x", { id: "x", issueId: "other", body: "@Sven", authorAgentId: null, authorUserId: "u" });
    await wake.onCommentCreated({ companyId, issueId, commentId: "x" });
    await wake.onRunEnded({ runId: "unknown" });
    expect(woken()).toEqual([]);
  });
});
