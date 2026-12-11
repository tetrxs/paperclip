import { beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { Agent, Issue, IssueComment, PluginContext } from "@paperclipai/plugin-sdk";
import { createTestHarness, type TestHarness } from "@paperclipai/plugin-sdk/testing";
import manifest from "../../../src/manifest.js";
import { handleCommentCreated } from "../../../src/features/mention-wake/handler.js";
import { WakeHistory } from "../../../src/features/mention-wake/history.js";
import { DEFAULT_LIMITS } from "../../../src/features/mention-wake/policy.js";
import { NOTICE_MARKER, PROMPT_HEADER_PREFIX } from "../../../src/features/mention-wake/prompt.js";

const companyId = "c0000000-0000-4000-8000-000000000000";
const issueId = "i0000000-0000-4000-8000-000000000000";
const ids = {
  emil: "e0000000-0000-4000-8000-000000000001",
  sven: "e0000000-0000-4000-8000-000000000002",
  paula: "e0000000-0000-4000-8000-000000000003",
  rita: "e0000000-0000-4000-8000-000000000004",
};

function agent(id: string, name: string, status = "idle"): Agent {
  return { id, companyId, name, status } as unknown as Agent;
}

let harness: TestHarness;
let history: WakeHistory;
let clock: number;
let commentSeq = 0;
let invoke: MockInstance<PluginContext["agents"]["invoke"]>;

function addComment(body: string, author: { agentId?: string; userId?: string }): IssueComment {
  commentSeq += 1;
  const comment = {
    id: `d0000000-0000-4000-8000-${String(commentSeq).padStart(12, "0")}`,
    companyId,
    issueId,
    body,
    authorAgentId: author.agentId ?? null,
    authorUserId: author.userId ?? null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as unknown as IssueComment;
  return comment;
}

async function post(body: string, author: { agentId?: string; userId?: string } = { userId: "user-1" }) {
  const comment = addComment(body, author);
  seededComments.push(comment);
  harness.seed({ issueComments: [...seededComments] });
  await handleCommentCreated(
    harness.ctx,
    {
      eventId: `ev-${commentSeq}`,
      eventType: "issue.comment.created",
      companyId,
      entityId: issueId,
      entityType: "issue",
      occurredAt: new Date().toISOString(),
      actorType: author.agentId ? "agent" : "user",
      actorId: author.agentId ?? author.userId ?? null,
      payload: { commentId: comment.id },
    } as never,
    { history, limits: DEFAULT_LIMITS, now: () => clock },
  );
}

let seededComments: IssueComment[] = [];

beforeEach(() => {
  harness = createTestHarness({ manifest });
  history = new WakeHistory();
  clock = 1_000_000;
  seededComments = [];
  harness.seed({
    agents: [agent(ids.emil, "Emil"), agent(ids.sven, "Sven"), agent(ids.paula, "Paula"), agent(ids.rita, "Rita", "paused")],
    issues: [{ id: issueId, companyId, identifier: "WEB-7", title: "Plugin bauen", status: "in_progress", assigneeAgentId: ids.emil } as unknown as Issue],
  });
  invoke = vi.spyOn(harness.ctx.agents, "invoke");
});

const wokenAgents = () => invoke.mock.calls.map((call) => call[0]);

describe("handleCommentCreated", () => {
  it("wakes a mentioned agent with a prompt about the issue", async () => {
    await post("@Sven bitte einmal draufschauen", { agentId: ids.emil });
    expect(wokenAgents()).toEqual([ids.sven]);
    const [, calledCompany, options] = invoke.mock.calls[0];
    expect(calledCompany).toBe(companyId);
    expect(options).toMatchObject({ reason: "mention" });
    expect((options as { prompt: string }).prompt.startsWith(`${PROMPT_HEADER_PREFIX}${issueId}`)).toBe(true);
    expect((options as { prompt: string }).prompt).toContain("Emil hat dich in WEB-7");
  });

  it("wakes every mentioned agent once, in order", async () => {
    await post(`@Sven und [@Paula](agent://${ids.paula}), bitte beide. Nochmal @Sven.`);
    expect(wokenAgents()).toEqual([ids.sven, ids.paula]);
  });

  it("leaves the assignee to Paperclip and never wakes the author", async () => {
    await post("@Emil und @Sven", { agentId: ids.sven });
    expect(wokenAgents()).toEqual([]);
  });

  it("does not wake paused agents or anyone for code, e-mail or word parts", async () => {
    await post("@Rita `@Sven` team@Paula.de @Svenja");
    expect(wokenAgents()).toEqual([]);
  });

  it("stops ping-pong with the per-agent cooldown", async () => {
    await post("@Sven bitte", { agentId: ids.paula });
    await post("@Paula zurück an dich", { agentId: ids.sven });
    await post("@Sven nochmal", { agentId: ids.paula });
    await post("@Paula nochmal", { agentId: ids.sven });
    expect(wokenAgents()).toEqual([ids.sven, ids.paula]);
    clock += DEFAULT_LIMITS.perAgentCooldownMs;
    await post("@Sven nach der Pause", { agentId: ids.paula });
    expect(wokenAgents()).toEqual([ids.sven, ids.paula, ids.sven]);
  });

  it("writes one notice when the per-issue limit is reached and never reacts to it", async () => {
    const createComment = vi.spyOn(harness.ctx.issues, "createComment");
    const extra = Array.from({ length: 7 }, (_, index) => agent(`f0000000-0000-4000-8000-00000000000${index}`, `Helfer${index}`));
    harness.seed({ agents: extra });
    await post(extra.map((helper) => `@${helper.name}`).join(" "));
    await post(extra.map((helper) => `@${helper.name}`).join(" "));
    expect(invoke).toHaveBeenCalledTimes(DEFAULT_LIMITS.perIssuePerHour);
    expect(createComment).toHaveBeenCalledTimes(1);
    expect(createComment.mock.calls[0][1]).toContain(NOTICE_MARKER);

    invoke.mockClear();
    await post(`${NOTICE_MARKER} @Sven`);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("keeps going when one wake fails", async () => {
    invoke.mockRejectedValueOnce(new Error("busy"));
    await post("@Sven und @Paula");
    expect(wokenAgents()).toEqual([ids.sven, ids.paula]);
    expect(harness.logs.some((entry) => entry.level === "warn" && entry.message === "mention not delivered")).toBe(true);
  });

  it("ignores events without a comment id or with an unknown comment", async () => {
    const deps = { history, limits: DEFAULT_LIMITS, now: () => clock };
    await handleCommentCreated(harness.ctx, { eventType: "issue.comment.created", companyId, entityId: issueId, payload: {} } as never, deps);
    await handleCommentCreated(harness.ctx, { eventType: "issue.comment.created", companyId, entityId: issueId, payload: { commentId: "missing" } } as never, deps);
    expect(invoke).not.toHaveBeenCalled();
  });
});
