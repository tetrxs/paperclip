import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it } from "vitest";
import { boardNotifyMessages, chatEndpoints, issueComments, issueThreadInteractions } from "@paperclipai/db";
import { issueService } from "../../services/issues.js";
import { issueThreadInteractionService } from "../../services/issue-thread-interactions.js";
import { type TestDb, describeEmbeddedPostgres, makeMessage, makeThread } from "./providers.js";
import { createChatChannelHarness } from "./harness.js";

// Webscale (G2 stage B): answers to the board notifier's DMs go back into the task.
describeEmbeddedPostgres("chat channels: answers to board notifications", () => {
  const h = createChatChannelHarness();
  let db!: TestDb;
  const previousApi = process.env.PAPERCLIP_DISCORD_API_URL;
  beforeAll(() => {
    db = h.db;
    // The note back to the person must not leave the test.
    process.env.PAPERCLIP_DISCORD_API_URL = "http://127.0.0.1:9";
  });
  afterAll(() => {
    if (previousApi === undefined) delete process.env.PAPERCLIP_DISCORD_API_URL;
    else process.env.PAPERCLIP_DISCORD_API_URL = previousApi;
  });
  const { seedCompany, configuredDiscordEndpoint, deliverMessage, linkLifecycleFixtureActor } = h;

  async function setup() {
    const fixture = await seedCompany();
    const context = await configuredDiscordEndpoint(fixture);
    const { endpoint, callbacks } = context;
    await db.update(chatEndpoints).set({ status: "active" }).where(eq(chatEndpoints.id, endpoint.id));
    const externalUserId = "444444444444444477";
    const dm = makeThread({ channelId: "666666666666666601", id: "discord:@me:666666666666666601", isDM: true });
    // A first plain DM makes Paperclip know the person; then link them.
    await deliverMessage({
      callbacks, endpointId: endpoint.id, provider: "discord", thread: dm.thread, trigger: "dm" as never,
      message: makeMessage({ id: "777777777777777701", text: "hello", userId: externalUserId }),
    });
    await linkLifecycleFixtureActor({ companyId: fixture.companyId, endpointId: endpoint.id, externalId: externalUserId });
    const issue = await issueService(db).create(fixture.companyId, {
      title: "Write the launch post", status: "in_progress", assigneeAgentId: fixture.assignedAgentId,
    } as never);
    return { ...context, fixture, externalUserId, dm, issue };
  }

  it("puts a reply to a notice into the task as the person's comment and wakes the assignee", async () => {
    const { endpoint, callbacks, fixture, externalUserId, dm, issue, wakeup, service } = await setup();
    try {
      await db.insert(boardNotifyMessages).values({
        companyId: fixture.companyId, endpointId: endpoint.id, recipientUserId: "owner-user",
        providerChannelId: "666666666666666601", providerMessageId: "888888888888888801", kind: "agent_message", issueId: issue.id,
      });
      const before = wakeup.mock.calls.length;
      const reply = makeMessage({
        id: "777777777777777702", text: "Please add a picture.", userId: externalUserId,
        raw: { id: "777777777777777702", message_reference: { message_id: "888888888888888801" } },
      });
      await deliverMessage({ callbacks, endpointId: endpoint.id, provider: "discord", thread: dm.thread, trigger: "dm" as never, message: reply });
      await deliverMessage({ callbacks, endpointId: endpoint.id, provider: "discord", thread: dm.thread, trigger: "dm" as never, message: reply });

      const comments = await db.select().from(issueComments).where(eq(issueComments.issueId, issue.id));
      expect(comments.map((c) => ({ body: c.body, authorUserId: c.authorUserId }))).toEqual([{ body: "Please add a picture.", authorUserId: "owner-user" }]);
      const wakes = wakeup.mock.calls.slice(before);
      expect(wakes).toHaveLength(1);
      expect(wakes[0]?.[0]).toBe(fixture.assignedAgentId);
      expect(wakes[0]?.[1]).toMatchObject({ reason: "issue_commented", payload: { issueId: issue.id, commentId: comments[0]!.id } });
    } finally {
      await service.shutdown();
    }
  });

  it("answers a question when the person clicks one of its buttons", async () => {
    const { endpoint, callbacks, fixture, externalUserId, issue, service } = await setup();
    try {
      const created = await issueThreadInteractionService(db).create(issue, {
        kind: "ask_user_questions",
        continuationPolicy: "wake_assignee",
        payload: {
          version: 1,
          questions: [{ id: "tone", prompt: "Which tone?", selectionMode: "single", options: [{ id: "a", label: "Playful" }, { id: "b", label: "Serious" }] }],
        },
      } as never, { agentId: fixture.assignedAgentId });
      const interactionId = (created as { interaction?: { id: string }; id?: string }).interaction?.id ?? (created as { id: string }).id;
      await db.insert(boardNotifyMessages).values({
        companyId: fixture.companyId, endpointId: endpoint.id, recipientUserId: "owner-user",
        providerChannelId: "666666666666666601", providerMessageId: "888888888888888802", kind: "question_open",
        issueId: issue.id, interactionId, optionIds: ["a", "b"],
      });
      const click = (userId: string) => callbacks.onAction!({
        endpointId: endpoint.id,
        provider: "discord",
        event: {
          actionId: `pcbn:${interactionId}:1`, value: "", messageId: "888888888888888802", threadId: "discord:@me:666666666666666601",
          user: { userId, userName: "vincent", fullName: "Vincent", isBot: false, isMe: false, isSystem: false },
          raw: {},
        },
      } as never);

      await click(externalUserId);
      const [answered] = await db.select().from(issueThreadInteractions).where(and(eq(issueThreadInteractions.id, interactionId)));
      expect(answered?.status).toBe("answered");
      expect(answered?.resolvedByUserId).toBe("owner-user");
      expect(answered?.result).toMatchObject({ answers: [{ questionId: "tone", optionIds: ["b"] }] });
    } finally {
      await service.shutdown();
    }
  });

  it("puts the person's Done from an action message into the task and wakes the assignee", async () => {
    const { endpoint, callbacks, fixture, externalUserId, issue, wakeup, service } = await setup();
    try {
      await db.insert(boardNotifyMessages).values({
        companyId: fixture.companyId, endpointId: endpoint.id, recipientUserId: "owner-user",
        providerChannelId: "666666666666666601", providerMessageId: "888888888888888803", kind: "action_needed", issueId: issue.id,
      });
      const before = wakeup.mock.calls.length;
      await callbacks.onAction!({
        endpointId: endpoint.id,
        provider: "discord",
        event: {
          actionId: `pcbn:act:${issue.id}:0`, value: "", messageId: "888888888888888803", threadId: "discord:@me:666666666666666601",
          user: { userId: externalUserId, userName: "vincent", fullName: "Vincent", isBot: false, isMe: false, isSystem: false },
          raw: {},
        },
      } as never);

      const comments = await db.select().from(issueComments).where(eq(issueComments.issueId, issue.id));
      expect(comments.map((c) => ({ body: c.body, authorUserId: c.authorUserId }))).toEqual([{ body: "Done: I did what was asked.", authorUserId: "owner-user" }]);
      const wakes = wakeup.mock.calls.slice(before);
      expect(wakes.map((call) => call[0])).toEqual([fixture.assignedAgentId]);
    } finally {
      await service.shutdown();
    }
  });
});
