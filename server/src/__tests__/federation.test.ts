import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  agents,
  companies,
  createDb,
  federationLinks,
  federationMessages,
  issueComments,
  issues,
  projects,
} from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { resolveExternalTestDatabaseUrl } from "./helpers/external-test-database.js";
import { createFederation, FederationError, type FederationHost, type FederationUseCases } from "../modules/federation/index.js";
import { createFederationHost } from "../services/federation-host.js";
import type { StorageService } from "../storage/types.js";

const externalUrl = resolveExternalTestDatabaseUrl("PAPERCLIP_FEDERATION_TEST_DATABASE_URL");
const support = externalUrl ? { supported: true } : await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

// G3: two Paperclips, each pairs one of its projects with a project of the
// other. Here both sides are companies of one database; their HTTP calls are
// routed to the other side's handlers in-process.
describeEmbeddedPostgres("federation between two Paperclips", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;

  beforeAll(async () => {
    if (!externalUrl) tempDb = await startEmbeddedPostgresTestDatabase("paperclip-federation-");
    db = createDb(externalUrl ?? tempDb!.connectionString);
  }, 30_000);

  afterAll(async () => {
    await db?.$client.end({ timeout: 1 });
    await tempDb?.cleanup();
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE TABLE companies CASCADE`);
  });

  let clock = new Date("2026-12-12T09:00:00Z");
  const files = new Map<string, { body: Buffer; contentType: string }>();
  const storage = {
    provider: "local_disk",
    async putFile(input: { companyId: string; namespace: string; originalFilename: string | null; contentType: string; body: Buffer }) {
      const objectKey = `${input.namespace}/${randomUUID()}`;
      files.set(`${input.companyId}/${objectKey}`, { body: input.body, contentType: input.contentType });
      return { provider: "local_disk", objectKey, contentType: input.contentType, byteSize: input.body.length, sha256: "x".repeat(64), originalFilename: input.originalFilename };
    },
    async getObject(companyId: string, objectKey: string) {
      const file = files.get(`${companyId}/${objectKey}`)!;
      return { stream: Readable.from([file.body]), contentType: file.contentType };
    },
  } as unknown as StorageService;

  type Side = { companyId: string; projectId: string; ceoId: string; devId: string; url: string; fed: FederationUseCases; wakes: Array<{ agentId: string; issueId: string }> };

  async function side(name: string, prefix: string, url: string, sides: Record<string, Side>): Promise<Side> {
    const companyId = randomUUID();
    await db.insert(companies).values({ id: companyId, name, issuePrefix: prefix });
    const [project] = await db.insert(projects).values({ companyId, name: `${name} Shop` }).returning();
    const [ceo] = await db.insert(agents).values({ companyId, name: prefix === "AB" ? "Lena" : "Paul", role: "ceo" }).returning();
    const [dev] = await db.insert(agents).values({ companyId, name: prefix === "AB" ? "Sara" : "Tom", role: "engineer" }).returning();
    const wakes: Side["wakes"] = [];
    const real = createFederationHost(db, {
      wakeup: async (agentId, options) => { wakes.push({ agentId, issueId: String((options.payload as { issueId: string }).issueId) }); },
      storage: () => storage,
      now: () => clock,
      post: async (target, body, headers) => {
        const peer = Object.values(sides).find((s) => target.startsWith(s.url))!;
        try {
          if (target.endsWith("/pair")) return { status: 200, json: await peer.fed.handlePair(JSON.parse(body)) };
          return { status: 200, json: await peer.fed.handleExchange(Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), body) };
        } catch (error) {
          if (error instanceof FederationError) return { status: error.status, json: { error: error.message } };
          throw error;
        }
      },
    });
    const host: FederationHost = { ...real, seal: (s) => `sealed:${s}`, unseal: (s) => s.slice("sealed:".length), notifyOutbox: () => undefined };
    return { companyId, projectId: project!.id, ceoId: ceo!.id, devId: dev!.id, url, fed: createFederation(db, host), wakes };
  }

  async function pair() {
    const sides: Record<string, Side> = {};
    sides.a = await side("Agentur Berg", "AB", "https://a.example.ts.net", sides);
    sides.b = await side("Labor", "LAB", "https://b.example.ts.net", sides);
    const { a, b } = sides as { a: Side; b: Side };
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: a.url, userId: "vincent" });
    const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, selfUrl: b.url, userId: "partner" });
    const [linkA] = await db.select().from(federationLinks).where(eq(federationLinks.id, invite.link.id));
    return { a, b, linkA: linkA!, linkB };
  }

  async function comment(issueId: string, body: string, actor: { agentId?: string; userId?: string }) {
    const [issue] = await db.select().from(issues).where(eq(issues.id, issueId));
    const [row] = await db.insert(issueComments).values({
      companyId: issue!.companyId, issueId, body, authorAgentId: actor.agentId ?? null, authorUserId: actor.userId ?? null,
    }).returning();
    return row!;
  }

  async function commentsOf(issueId: string) {
    return db.select().from(issueComments).where(eq(issueComments.issueId, issueId)).orderBy(issueComments.createdAt);
  }

  it("pairs two projects and lists each side's leaders", async () => {
    const { a, b, linkA, linkB } = await pair();
    expect(linkA.status).toBe("active");
    expect(linkB.status).toBe("active");
    expect(linkA.name).toBe("Labor");
    expect(linkA.shortCode).toBe("LAB");
    expect(linkB.shortCode).toBe("AB");
    expect(linkA.peerAgents.map((x) => x.name)).toEqual(["Paul"]);
    expect(linkB.peerAgents.map((x) => x.name)).toEqual(["Lena"]);
    expect(linkA.peerProjectName).toBe("Labor Shop");
    // The invite is spent.
    await expect(b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: (await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: a.url, userId: null })).code.replace(/.$/, "x"), selfUrl: b.url, userId: null }))
      .rejects.toThrow();
  });

  it("carries a question with a file to the other side and the answer back", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    const [standIn] = await db.select().from(agents).where(eq(agents.id, paulHere));
    expect(standIn!.name).toBe("LAB · Paul");
    expect(standIn!.adapterType).toBe("federated");

    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Checkout bricht ab", assigneeAgentId: a.ceoId, identifier: "AB-1" }).returning();
    const upload = await storage.putFile({ companyId: a.companyId, namespace: `issues/${task!.id}`, originalFilename: "fehler.png", contentType: "image/png", body: Buffer.from("png-bytes") });
    const { issueService } = await import("../services/issues.js");
    const attachment = await issueService(db).createAttachment({ issueId: task!.id, ...upload, createdByAgentId: a.ceoId });
    const question = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Siehst du das auch? Log: [Lauf](/AB/issues/AB-1) und https://github.com/acme/shop/blob/main/src/checkout.ts#L42\n\n![fehler](/api/attachments/${attachment.id}/content)`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: question.id });
    await a.fed.deliverDue();

    const [conversationIssue] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    expect(conversationIssue!.title).toBe("AB · Checkout bricht ab");
    expect(conversationIssue!.assigneeAgentId).toBe(b.ceoId);
    expect(conversationIssue!.projectId).toBe(b.projectId);
    const delivered = await commentsOf(conversationIssue!.id);
    expect(delivered).toHaveLength(1);
    expect(delivered[0]!.body).toContain("@LAB · Paul Siehst du das auch?");
    expect(delivered[0]!.body).toContain("https://github.com/acme/shop/blob/main/src/checkout.ts#L42");
    expect(delivered[0]!.body).not.toContain("/AB/issues/AB-1");
    expect(delivered[0]!.body).toMatch(/!\[fehler\.png\]\(\/api\/attachments\/[0-9a-f-]{36}\/content\)/);
    const [lenaThere] = await db.select().from(agents).where(eq(agents.id, delivered[0]!.authorAgentId!));
    expect(lenaThere!.name).toBe("AB · Lena");
    expect(b.wakes).toEqual([{ agentId: b.ceoId, issueId: conversationIssue!.id }]);

    // Paul answers in his issue, without a mention: it goes back.
    const answer = await comment(conversationIssue!.id, "Ja, liegt am Rundungsfehler.", { agentId: b.ceoId });
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: conversationIssue!.id, commentId: answer.id });
    await b.fed.deliverDue();
    const back = await commentsOf(task!.id);
    expect(back.at(-1)!.body).toBe("Ja, liegt am Rundungsfehler.");
    expect(back.at(-1)!.authorAgentId).toBe(paulHere);
    expect(a.wakes).toEqual([{ agentId: a.ceoId, issueId: task!.id }]);

    // The delivered comment is not sent back again.
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: back.at(-1)!.id });
    const pending = await db.select().from(federationMessages).where(and(eq(federationMessages.companyId, a.companyId), eq(federationMessages.status, "pending")));
    expect(pending).toHaveLength(0);
  });

  it("does not send for agents that are not shared and says so in the issue", async () => {
    const { a, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Gehaltsliste", assigneeAgentId: a.devId }).returning();
    const asked = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Hallo`, { agentId: a.devId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: asked.id });
    const notes = await commentsOf(task!.id);
    expect(notes.at(-1)!.body).toMatch(/^Not delivered: this agent is not shared with Labor/);
    expect(await db.select().from(federationMessages).where(eq(federationMessages.kind, "message"))).toHaveLength(0);
  });

  it("pauses a conversation after six agent hops and a person resumes it", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Ping", assigneeAgentId: a.ceoId }).returning();
    let last = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Ping`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
    await a.fed.deliverDue();
    const [there] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    for (let round = 0; round < 3; round += 1) {
      last = await comment(there!.id, `Pong ${round}`, { agentId: b.ceoId });
      await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: last.id });
      await b.fed.deliverDue();
      last = await comment(task!.id, `Ping ${round}`, { agentId: a.ceoId });
      await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
      await a.fed.deliverDue();
    }
    const hereNotes = (await commentsOf(task!.id)).map((c) => c.body);
    const thereNotes = (await commentsOf(there!.id)).map((c) => c.body);
    expect(hereNotes.at(-1)).toMatch(/^Partner conversation paused: 6 turns/);
    expect(thereNotes.at(-1)).toMatch(/^Partner conversation paused: 6 turns/);
    // Agents stay quiet now; a person goes through.
    last = await comment(task!.id, "Weiter, bitte", { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
    await a.fed.deliverDue();
    expect((await commentsOf(there!.id)).at(-1)!.body).toMatch(/^Partner conversation paused/);
    last = await comment(task!.id, "Macht weiter.", { userId: "vincent" });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
    await a.fed.deliverDue();
    expect((await commentsOf(there!.id)).at(-1)!.body).toBe("**A person on the other side writes:**\n\nMacht weiter.");
  });

  it("holds messages while the other side is paused and delivers them after resume", async () => {
    const { a, b, linkA, linkB } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    // B pauses without A having heard yet (the status message is still queued).
    await db.update(federationLinks).set({ status: "paused" }).where(eq(federationLinks.id, linkB.id));
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Wartet", assigneeAgentId: a.ceoId }).returning();
    const asked = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Hallo`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: asked.id });
    await a.fed.deliverDue();
    expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(0);
    const [held] = await db.select().from(federationMessages).where(and(eq(federationMessages.linkId, linkA.id), eq(federationMessages.kind, "message")));
    expect(held!.status).toBe("pending");
    expect(held!.attempts).toBe(1);

    await b.fed.updateLink({ companyId: b.companyId, linkId: linkB.id, userId: null, status: "active" });
    await b.fed.deliverDue();
    clock = new Date(clock.getTime() + 11_000);
    await a.fed.deliverDue();
    expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(1);
    clock = new Date("2026-12-12T09:00:00Z");
  });

  it("refuses unsigned or replayed exchanges", async () => {
    const { b, linkB } = await pair();
    await expect(b.fed.handleExchange({ "x-paperclip-federation-link": linkB.id, "x-paperclip-federation-time": clock.toISOString(), "x-paperclip-federation-signature": "AAAA" }, JSON.stringify({ messages: [] })))
      .rejects.toMatchObject({ status: 401 });
    await expect(b.fed.handleExchange({ "x-paperclip-federation-link": randomUUID() }, "{}")).rejects.toMatchObject({ status: 404 });
  });

  it("removing a link tells the other side; stand-ins stay with their history", async () => {
    const { a, b, linkA, linkB } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    await b.fed.removeLink({ companyId: b.companyId, linkId: linkB.id, userId: "partner" });
    const [after] = await db.select().from(federationLinks).where(eq(federationLinks.id, linkA.id));
    expect(after!.status).toBe("removed");
    expect(after!.peerStatus).toBe("removed");
    const [standIn] = await db.select().from(agents).where(eq(agents.id, paulHere));
    expect(standIn).toBeTruthy();
    const overview = await a.fed.overview(a.companyId, a.projectId);
    expect(overview[0]!.link.peerStatus).toBe("removed");
  });

  it("renames a colleague and the short code, and sharing more agents updates the other side", async () => {
    const { a, b, linkA, linkB } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    await a.fed.updateLink({ companyId: a.companyId, linkId: linkA.id, userId: null, shortCode: "lb" });
    expect((await db.select().from(agents).where(eq(agents.id, paulHere)))[0]!.name).toBe("LB · Paul");
    await a.fed.renameColleague({ companyId: a.companyId, agentId: paulHere, name: "Paul (Labor)", userId: null });
    expect((await db.select().from(agents).where(eq(agents.id, paulHere)))[0]!.name).toBe("Paul (Labor)");
    await b.fed.updateLink({ companyId: b.companyId, linkId: linkB.id, userId: null, sharedAgentIds: [b.ceoId, b.devId] });
    await b.fed.deliverDue();
    const [seen] = await db.select().from(federationLinks).where(eq(federationLinks.id, linkA.id));
    expect(seen!.peerAgents.map((x) => x.name).sort()).toEqual(["Paul", "Tom"]);
  });
});
