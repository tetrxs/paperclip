import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LIMITS } from "../domain/policy.js";
import { MENTION_NOTICE_MARKER, MENTION_PROMPT_HEADER_PREFIX } from "../domain/prompt.js";
import type { MentionAgent, MentionComment, MentionWakePorts } from "./ports.js";
import { createHandleCommentCreated } from "./use-cases.js";

const companyId = "c0000000-0000-4000-8000-000000000000";
const issueId = "a0000000-0000-4000-8000-000000000000";
const ids = {
  emil: "e0000000-0000-4000-8000-000000000001",
  sven: "e0000000-0000-4000-8000-000000000002",
  paula: "e0000000-0000-4000-8000-000000000003",
  rita: "e0000000-0000-4000-8000-000000000004",
};

let agents: MentionAgent[];
let comments: Map<string, MentionComment>;
let wakes: Array<{ agentId: string; prompt: string; authorAgentId: string | null }>;
let notices: string[];
let logs: Array<{ level: string; message: string }>;
let denied: Set<string>;
let failNextWake: boolean;
let clock: number;
let seq: number;
let handle: ReturnType<typeof createHandleCommentCreated>;

function ports(): MentionWakePorts {
  return {
    readComment: async (id) => comments.get(id) ?? null,
    readIssue: async (id) => (id === issueId
      ? { id, companyId, identifier: "WEB-7", title: "Build the plugin", assigneeAgentId: ids.emil }
      : null),
    listAgents: async () => agents,
    mentionDenied: async ({ targetAgentId }) => (denied.has(targetAgentId) ? "canReceiveMentionsFromAgents" : null),
    wakeAgent: async (input) => {
      wakes.push(input);
      if (failNextWake) {
        failNextWake = false;
        throw new Error("busy");
      }
      return `run-${wakes.length}`;
    },
    writeNotice: async ({ body }) => { notices.push(body); },
    log: (level, message) => { logs.push({ level, message }); },
    now: () => clock,
  };
}

async function post(body: string, author: { agentId?: string; userId?: string } = { userId: "user-1" }) {
  seq += 1;
  const id = `d0000000-0000-4000-8000-${String(seq).padStart(12, "0")}`;
  comments.set(id, { id, issueId, body, authorAgentId: author.agentId ?? null, authorUserId: author.userId ?? null });
  await handle({ companyId, issueId, commentId: id, actorType: author.agentId ? "agent" : "user", actorId: author.agentId ?? author.userId });
}

const woken = () => wakes.map((wake) => wake.agentId);

beforeEach(() => {
  agents = [
    { id: ids.emil, name: "Emil", status: "idle" },
    { id: ids.sven, name: "Sven", status: "idle" },
    { id: ids.paula, name: "Paula", status: "running" },
    { id: ids.rita, name: "Rita", status: "paused" },
  ];
  comments = new Map();
  wakes = [];
  notices = [];
  logs = [];
  denied = new Set();
  failNextWake = false;
  clock = 1_000_000;
  seq = 0;
  handle = createHandleCommentCreated(ports());
});

describe("mention wake on a new comment", () => {
  it("wakes a mentioned agent with a prompt about the issue", async () => {
    await post("@Sven please take a look", { agentId: ids.emil });
    expect(woken()).toEqual([ids.sven]);
    expect(wakes[0].prompt.startsWith(`${MENTION_PROMPT_HEADER_PREFIX}${issueId}`)).toBe(true);
    expect(wakes[0].prompt).toContain('Emil mentioned you in WEB-7 "Build the plugin"');
    expect(wakes[0].authorAgentId).toBe(ids.emil);
  });

  it("wakes every mentioned agent once, in order, also when it is busy", async () => {
    await post(`@Sven and [@Paula](agent://${ids.paula}), both please. Again @Sven.`);
    expect(woken()).toEqual([ids.sven, ids.paula]);
  });

  it("leaves the assignee to Paperclip and never wakes the author", async () => {
    await post("@Emil and @Sven", { agentId: ids.sven });
    expect(woken()).toEqual([]);
  });

  it("does not wake paused agents or anyone for code, e-mail or word parts", async () => {
    await post("@Rita `@Sven` team@Paula.de @Svenja");
    expect(woken()).toEqual([]);
  });

  it("respects the company's agent interaction settings", async () => {
    denied.add(ids.sven);
    await post("@Sven and @Paula", { agentId: ids.emil });
    expect(woken()).toEqual([ids.paula]);
  });

  it("stops ping-pong with the per-agent cooldown", async () => {
    await post("@Sven please", { agentId: ids.paula });
    await post("@Paula back to you", { agentId: ids.sven });
    await post("@Sven again", { agentId: ids.paula });
    await post("@Paula again", { agentId: ids.sven });
    expect(woken()).toEqual([ids.sven, ids.paula]);
    clock += DEFAULT_LIMITS.perAgentCooldownMs;
    await post("@Sven after the pause", { agentId: ids.paula });
    expect(woken()).toEqual([ids.sven, ids.paula, ids.sven]);
  });

  it("writes one notice at the per-issue limit and never reacts to it", async () => {
    const helpers = Array.from({ length: 7 }, (_, index) => ({ id: `f0000000-0000-4000-8000-00000000000${index}`, name: `Helper${index}`, status: "idle" }));
    agents.push(...helpers);
    const body = helpers.map((helper) => `@${helper.name}`).join(" ");
    await post(body);
    await post(body);
    expect(wakes).toHaveLength(DEFAULT_LIMITS.perIssuePerHour);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain(MENTION_NOTICE_MARKER);
    wakes = [];
    await post(`${MENTION_NOTICE_MARKER} @Sven`);
    expect(woken()).toEqual([]);
  });

  it("keeps going when one wake fails", async () => {
    failNextWake = true;
    await post("@Sven and @Paula");
    expect(woken()).toEqual([ids.sven, ids.paula]);
    expect(logs.some((entry) => entry.level === "warn" && entry.message === "mention wake not delivered")).toBe(true);
  });

  it("ignores events without a comment, with an unknown comment, or for another issue", async () => {
    await handle({ companyId, issueId, commentId: null });
    await handle({ companyId, issueId, commentId: "missing" });
    comments.set("x", { id: "x", issueId: "other", body: "@Sven", authorAgentId: null, authorUserId: "u" });
    await handle({ companyId, issueId, commentId: "x" });
    expect(woken()).toEqual([]);
  });
});
