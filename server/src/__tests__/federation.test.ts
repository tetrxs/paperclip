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

  // Addresses behind a firewall: posts and probes to them fail.
  const unreachable = new Set<string>();
  const posted: string[] = [];
  let lastPull: { headers: Record<string, string>; body: string } | null = null;
  beforeEach(() => {
    unreachable.clear();
    posted.length = 0;
    lastPull = null;
  });

  // A relay mailbox in these tests always belongs to side a.
  const RELAY = "https://relay.example.com";
  async function side(name: string, prefix: string, url: string, sides: Record<string, Side>, options: { pullHoldMs?: number; fallbackRelayUrl?: string; publicBaseUrl?: string } = {}): Promise<Side> {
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
        posted.push(target);
        if ([...unreachable].some((u) => target.startsWith(u))) throw new Error("connect ETIMEDOUT");
        const peer = target.startsWith(RELAY) ? sides.a! : Object.values(sides).find((s) => target.startsWith(s.url))!;
        const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
        try {
          if (target.endsWith("/pair")) return { status: 200, json: await peer.fed.handlePair(JSON.parse(body)) };
          if (target.endsWith("/pull")) {
            lastPull = { headers: lower, body };
            return { status: 200, json: await peer.fed.handlePull(lower, body) };
          }
          return { status: 200, json: await peer.fed.handleExchange(lower, body) };
        } catch (error) {
          if (error instanceof FederationError) return { status: error.status, json: { error: error.message } };
          throw error;
        }
      },
    });
    const host: FederationHost = {
      ...real,
      seal: (s) => `sealed:${s}`,
      unseal: (s) => s.slice("sealed:".length),
      notifyOutbox: () => undefined,
      linksChanged: () => undefined,
      probe: async (target) => { posted.push(`${target}/api/federation/v1/hello`); return ![...unreachable].some((u) => target.startsWith(u)); },
    };
    return { companyId, projectId: project!.id, ceoId: ceo!.id, devId: dev!.id, url, fed: createFederation(db, host, { pullHoldMs: options.pullHoldMs ?? 50, fallbackRelayUrl: options.fallbackRelayUrl, publicBaseUrl: options.publicBaseUrl }), wakes };
  }

  async function pair(options: { bUnreachable?: boolean; bAddress?: string; pullHoldMs?: number } = {}) {
    const sides: Record<string, Side> = {};
    sides.a = await side("Agentur Berg", "AB", "https://a.example.ts.net", sides, { pullHoldMs: options.pullHoldMs });
    sides.b = await side("Labor", "LAB", "https://b.example.ts.net", sides);
    const { a, b } = sides as { a: Side; b: Side };
    if (options.bUnreachable) unreachable.add(b.url);
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: a.url, userId: "vincent" });
    const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, selfUrl: options.bAddress ?? b.url, userId: "partner" });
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

  describe("one code, the way chosen by itself (V3)", () => {
    async function two(options: { relay?: boolean; aDirect?: string; bPublic?: string } = {}) {
      const sides: Record<string, Side> = {};
      sides.a = await side("Agentur Berg", "AB", "https://a.example.ts.net", sides, { fallbackRelayUrl: options.relay ? RELAY : undefined, publicBaseUrl: options.aDirect });
      sides.b = await side("Labor", "LAB", "https://b.example.ts.net", sides, { publicBaseUrl: options.bPublic });
      return sides as { a: Side; b: Side };
    }
    const linkOf = async (id: string) => (await db.select().from(federationLinks).where(eq(federationLinks.id, id)))[0]!;

    it("invites with the address Paperclip already knows, and the code also carries the relay", async () => {
      const { a } = await two({ relay: true, aDirect: "https://a.example.ts.net" });
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      expect(invite.link.selfUrl).toBe("https://a.example.ts.net");
      const decoded = JSON.parse(Buffer.from(invite.code.slice("pcv1.".length), "base64url").toString("utf8")) as { u: string; r?: string };
      expect(decoded.u).toBe("https://a.example.ts.net");
      expect(decoded.r).toMatch(/^https:\/\/relay\.example\.com\/relay\/v1\/to\/[A-Za-z0-9_-]{24}$/);
      // The open invite fetches from its relay mailbox, so the other side can come in either way.
      expect((await a.fed.relayMailboxes()).map((m) => m.mailbox)).toEqual([decoded.r!.split("/").at(-1)]);
    });

    it("joins directly when the inviting side answers, and the relay mailbox closes", async () => {
      const { a, b } = await two({ relay: true, aDirect: "https://a.example.ts.net", bPublic: "https://b.example.ts.net" });
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, userId: "partner" });
      expect(linkB.peerUrl).toBe("https://a.example.ts.net");
      expect(linkB.selfUrl).toBe("https://b.example.ts.net");
      expect(linkB.reachability).toBe("push");
      expect((await linkOf(invite.link.id)).selfUrl).toBe("https://a.example.ts.net");
      expect(await a.fed.relayMailboxes()).toEqual([]);
    });

    it("joins through the relay when the inviting side does not answer directly", async () => {
      const { a, b } = await two({ relay: true, aDirect: "https://a.example.ts.net" });
      unreachable.add(a.url);
      unreachable.add(b.url);
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, userId: "partner" });
      expect(linkB.peerUrl).toMatch(/^https:\/\/relay\.example\.com\/relay\/v1\/to\//);
      expect(linkB.selfUrl).toBe("");
      expect(linkB.reachability).toBe("self_pulls");
      const linkA = await linkOf(invite.link.id);
      expect(linkA.selfUrl).toBe(linkB.peerUrl); // A now gets everything through its mailbox
      expect(linkA.reachability).toBe("peer_pulls");
      expect((await a.fed.relayMailboxes()).map((m) => m.linkId)).toEqual([linkA.id]);
    });

    it("puts a relay that does not answer on the link, and takes it off when the relay answers again", async () => {
      const { a, b } = await two({ relay: true, aDirect: "https://a.example.ts.net" });
      unreachable.add(a.url);
      unreachable.add(b.url);
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, userId: "partner" });
      await a.fed.relayMailboxResult(invite.link.id, "fetch failed");
      expect((await linkOf(invite.link.id)).lastError).toBe("the relay at relay.example.com does not answer (fetch failed)");
      await a.fed.relayMailboxResult(invite.link.id, null);
      expect((await linkOf(invite.link.id)).lastError).toBeNull();
      // Another failure is not the relay's to clear.
      await db.update(federationLinks).set({ lastError: "status 500" }).where(eq(federationLinks.id, invite.link.id));
      await a.fed.relayMailboxResult(invite.link.id, null);
      expect((await linkOf(invite.link.id)).lastError).toBe("status 500");
    });

    it("greets the partner when its relay mailbox answers again, so what waited for it goes at once", async () => {
      const { a, b } = await two({ relay: true, aDirect: "https://a.example.ts.net", bPublic: "https://b.example.ts.net" });
      unreachable.add(a.url); // A is reached only through its mailbox; A reaches B directly
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, userId: "partner" });
      expect((await linkOf(invite.link.id)).reachability).toBe("push");
      await a.fed.relayMailboxResult(invite.link.id, "fetch failed");
      posted.length = 0;
      await a.fed.relayMailboxResult(invite.link.id, null);
      expect(posted).toEqual([`${b.url}/api/federation/v1/exchange`]);
    });

    it("invites through the relay alone when Paperclip knows no usable address", async () => {
      const { a } = await two({ relay: true, aDirect: "http://203.0.113.5:3100" });
      const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" });
      expect(invite.link.selfUrl).toMatch(/^https:\/\/relay\.example\.com\/relay\/v1\/to\//);
    });

    it("says what is missing when there is neither an address nor a relay", async () => {
      const { a } = await two();
      await expect(a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", userId: "vincent" }))
        .rejects.toMatchObject({ code: "no_address" });
    });
  });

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

  it("delivers what waited for a side as soon as that side is back and says hello, not after the backoff", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Neustart", assigneeAgentId: a.ceoId, identifier: "AB-9" }).returning();
    unreachable.add(b.url);
    const question = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Bist du da?`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: question.id });
    await a.fed.deliverDue();
    const [waiting] = await db.select().from(federationMessages).where(and(eq(federationMessages.companyId, a.companyId), eq(federationMessages.status, "pending")));
    expect(waiting!.attempts).toBe(1); // the next try waits for the backoff

    // B starts again and greets the sides it reaches; A sends at once.
    unreachable.delete(b.url);
    await b.fed.announce();
    await a.fed.deliverDue();
    const delivered = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    expect(delivered.map((i) => i.title)).toContain("AB · Neustart");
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

    // The asker closes its task. A late word from the other agent stays a note:
    // only a person writing again reopens a closed conversation task.
    await db.update(issues).set({ status: "done" }).where(eq(issues.id, task!.id));
    const late = await comment(conversationIssue!.id, "finished", { agentId: b.ceoId });
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: conversationIssue!.id, commentId: late.id });
    await b.fed.deliverDue();
    expect((await commentsOf(task!.id)).at(-1)!.body).toBe("finished");
    const [stillDone] = await db.select().from(issues).where(eq(issues.id, task!.id));
    expect(stillDone!.status).toBe("done");
  });

  it("a person's agent chat with a colleague goes to the partner's agent, and the answers come back into the chat", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    // The agent chat: a task of the person with the stand-in, no project.
    const [chat] = await db.insert(issues).values({
      companyId: a.companyId, title: "Chat with LAB · Paul", assigneeAgentId: paulHere, identifier: "AB-9",
      conversationAgentId: paulHere, conversationUserId: "vincent", conversationState: "waiting", status: "in_review",
    }).returning();
    const hello = await comment(chat!.id, "Hallo Paul, ist Rechnung 4711 bezahlt?", { userId: "vincent" });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: chat!.id, commentId: hello.id });
    await a.fed.deliverDue();

    const [there] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    expect(there!.assigneeAgentId).toBe(b.ceoId);
    expect(there!.description).toContain("a person");
    const arrived = await commentsOf(there!.id);
    expect(arrived).toHaveLength(1);
    expect(arrived[0]!.body).toBe("Hallo Paul, ist Rechnung 4711 bezahlt?");
    const [asker] = await db.select().from(agents).where(eq(agents.id, arrived[0]!.authorAgentId!));
    expect(asker!.name).toMatch(/^AB · /);
    expect(b.wakes).toEqual([{ agentId: b.ceoId, issueId: there!.id }]);

    const answer = await comment(there!.id, "Ja, am 3.12. eingegangen.", { agentId: b.ceoId });
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: answer.id });
    await b.fed.deliverDue();
    const inChat = await commentsOf(chat!.id);
    expect(inChat.at(-1)!.body).toBe("Ja, am 3.12. eingegangen.");
    expect(inChat.at(-1)!.authorAgentId).toBe(paulHere);
    // A person is not woken like an agent.
    expect(a.wakes).toEqual([]);

    // Paul closed his conversation task; the next chat message reopens it and wakes him.
    await db.update(issues).set({ status: "done" }).where(eq(issues.id, there!.id));
    b.wakes.length = 0;
    const again = await comment(chat!.id, "Danke!", { userId: "vincent" });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: chat!.id, commentId: again.id });
    await a.fed.deliverDue();
    expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(1);
    expect((await commentsOf(there!.id)).at(-1)!.body).toBe("Danke!");
    expect((await db.select().from(issues).where(eq(issues.id, there!.id)))[0]!.status).toBe("todo");
    expect(b.wakes).toEqual([{ agentId: b.ceoId, issueId: there!.id }]);
    // After the partner answered, the chat waits for the person again.
    expect((await db.select().from(issues).where(eq(issues.id, chat!.id)))[0]!.conversationState).toBe("waiting");
  });

  it("only a stand-in may answer in a chat without a run", async () => {
    const { a } = await pair();
    const [chat] = await db.insert(issues).values({
      companyId: a.companyId, title: "Chat with Lena", assigneeAgentId: a.ceoId, identifier: "AB-8",
      conversationAgentId: a.ceoId, conversationUserId: "vincent", conversationState: "waiting", status: "in_review",
    }).returning();
    const { issueService } = await import("../services/issues.js");
    await expect(issueService(db).addComment(chat!.id, "Ich bin es.", { agentId: a.ceoId }, { federatedChatReply: true }))
      .rejects.toThrow("Only a partner's stand-in");
  });

  it("someone else's comment in a person's chat stays home", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    const [chat] = await db.insert(issues).values({
      companyId: a.companyId, title: "Chat with LAB · Paul", assigneeAgentId: paulHere, identifier: "AB-9",
      conversationAgentId: paulHere, conversationUserId: "vincent", conversationState: "waiting", status: "in_review",
    }).returning();
    const other = await comment(chat!.id, "Ich schaue mit.", { userId: "someone-else" });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: chat!.id, commentId: other.id });
    await a.fed.deliverDue();
    expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(0);
  });

  it("a partner's message also leaves a note in the one task the agent is working on there (G3 L1)", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    const [running] = await db.insert(issues).values({ companyId: b.companyId, projectId: b.projectId, title: "Plan 2: PayPal", assigneeAgentId: b.ceoId, status: "in_progress", identifier: "LAB-7" }).returning();
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Plan 1: Rechnung", assigneeAgentId: a.ceoId, identifier: "AB-1" }).returning();
    const learning = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Learning: Webhooks kommen doppelt, nach Ereignis-ID entdoppeln.`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: learning.id });
    await a.fed.deliverDue();

    const notes = await commentsOf(running!.id);
    expect(notes).toHaveLength(1);
    expect(notes[0]!.body).toContain("Webhooks kommen doppelt");
    expect(notes[0]!.body).toMatch(/LAB-\d+|conversation/i);
    // Only the conversation wakes Paul; the note waits for his next look at the task.
    expect(b.wakes).toHaveLength(1);
    expect(b.wakes[0]!.issueId).not.toBe(running!.id);
    // The note is not sent back to the partner.
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: running!.id, commentId: notes[0]!.id });
    expect(await db.select().from(federationMessages).where(and(eq(federationMessages.companyId, b.companyId), eq(federationMessages.status, "pending")))).toHaveLength(0);

    // A follow-up in the same conversation does not repeat the note.
    const more = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Und Rückerstattungen auch.`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: more.id });
    await a.fed.deliverDue();
    expect(await commentsOf(running!.id)).toHaveLength(1);
  });

  it("leaves no note when it is unclear which task the agent is on (G3 L1)", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: "vincent" });
    const two = await db.insert(issues).values([
      { companyId: b.companyId, projectId: b.projectId, title: "Plan 2", assigneeAgentId: b.ceoId, status: "in_progress" },
      { companyId: b.companyId, projectId: b.projectId, title: "Plan 3", assigneeAgentId: b.ceoId, status: "in_progress" },
    ]).returning();
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Plan 1", assigneeAgentId: a.ceoId }).returning();
    const learning = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Learning`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: learning.id });
    await a.fed.deliverDue();
    for (const issue of two) expect(await commentsOf(issue.id)).toHaveLength(0);
  });

  it("does not send for agents that are not shared and says so in the issue", async () => {
    const { a, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Gehaltsliste", assigneeAgentId: a.devId }).returning();
    const asked = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Hallo`, { agentId: a.devId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: asked.id });
    const notes = await commentsOf(task!.id);
    expect(notes.at(-1)!.body).toMatch(/^Not delivered: this agent is not shared with Labor/);
    // A note from Paperclip, not words of the partner's agent.
    expect(notes.at(-1)).toMatchObject({ authorType: "system", authorAgentId: null });
    expect(notes.at(-1)!.presentation).toMatchObject({ kind: "system_notice", tone: "warning" });
    expect(notes.at(-1)!.presentation?.title).toMatch(/^Not delivered to Labor/);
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
    expect((await commentsOf(task!.id)).at(-1)).toMatchObject({ authorType: "system", authorAgentId: null });
    // Agents stay quiet now; a person goes through.
    last = await comment(task!.id, "Weiter, bitte", { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
    await a.fed.deliverDue();
    expect((await commentsOf(there!.id)).at(-1)!.body).toMatch(/^Partner conversation paused/);
    last = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Macht weiter.`, { userId: "vincent" });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: last.id });
    await a.fed.deliverDue();
    expect((await commentsOf(there!.id)).at(-1)!.body).toBe("**A person on the other side writes:**\n\n@LAB · Paul Macht weiter.");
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

  it("colleagues look as they do at home and carry the name this side gave the partner", async () => {
    const { a, b, linkA, linkB } = await pair();
    const look = { schemaVersion: 1, characterVersion: "cap-v1", paletteId: "coral-mint", customAvatarAssetId: randomUUID(),
      built: { style: "avataaars", seed: "Paul", options: { clothing: "hoodie" } } };
    await db.update(agents).set({ appearance: look as never, title: "Buchhaltung", capabilities: "Bucht Rechnungen und klärt Zahlungen." }).where(eq(agents.id, b.ceoId));
    await b.fed.onAgentChanged({ companyId: b.companyId, agentId: b.ceoId });
    await b.fed.deliverDue();
    const [seen] = await db.select().from(federationLinks).where(eq(federationLinks.id, linkA.id));
    const paul = seen!.peerAgents[0]!;
    // The uploaded picture is private to its Paperclip; the built one travels.
    expect(paul.appearance).toEqual({ schemaVersion: 1, characterVersion: "cap-v1", paletteId: "coral-mint", built: look.built });
    expect(paul.description).toBe("Bucht Rechnungen und klärt Zahlungen.");
    expect(paul.title).toBe("Buchhaltung");

    await a.fed.updateLink({ companyId: a.companyId, linkId: linkA.id, userId: null, name: "Vincent" });
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: paul.id, userId: null });
    const [standIn] = await db.select().from(agents).where(eq(agents.id, paulHere));
    expect(standIn!.appearance).toEqual(paul.appearance);
    expect(standIn!.title).toBe("Buchhaltung");
    expect(standIn!.capabilities).toBe("Bucht Rechnungen und klärt Zahlungen.");
    expect(standIn!.adapterConfig).toMatchObject({ remoteName: "Paul", partnerName: "Vincent" });

    // A new look and a new partner name reach the stand-in too.
    await db.update(agents).set({ appearance: { ...look, paletteId: "deep-tide" } as never }).where(eq(agents.id, b.ceoId));
    await b.fed.onAgentChanged({ companyId: b.companyId, agentId: b.ceoId });
    await b.fed.deliverDue();
    await a.fed.updateLink({ companyId: a.companyId, linkId: linkA.id, userId: null, name: "Vincent T." });
    const [after] = await db.select().from(agents).where(eq(agents.id, paulHere));
    expect((after!.appearance as { paletteId: string }).paletteId).toBe("deep-tide");
    expect(after!.adapterConfig).toMatchObject({ partnerName: "Vincent T." });
    // An agent that is not shared changes nothing on the other side.
    const before = posted.length;
    await b.fed.onAgentChanged({ companyId: b.companyId, agentId: b.devId });
    await b.fed.deliverDue();
    expect(posted.length).toBe(before);
    void linkB;
  });

  it("shares learnings with every agent of the partner project; only the writer takes one back", async () => {
    const { a, b, linkA, linkB } = await pair();
    // An agent of A writes a learning for all partners of the project.
    const added = await a.fed.addLearnings({ companyId: a.companyId, projectId: a.projectId, text: "  Steuer pro Position runden, nicht auf die Summe.  ",
      author: { agentId: a.ceoId, userId: null, name: "Lena" } });
    expect(added).toHaveLength(1);
    await a.fed.deliverDue();
    const onB = await b.fed.learnings(b.companyId, linkB.id);
    expect(onB.map((l) => [l.text, l.authorName, l.origin])).toEqual([["Steuer pro Position runden, nicht auf die Summe.", "Lena", "peer"]]);
    // A person on B answers with one of their own a minute later; both sides list both, newest first.
    clock = new Date(clock.getTime() + 60_000);
    await b.fed.addLearnings({ companyId: b.companyId, projectId: b.projectId, linkId: linkB.id, text: "Zahlungen nach ID entprellen.", author: { agentId: null, userId: "u1", name: "Berg Board" } });
    await b.fed.deliverDue();
    expect((await a.fed.learnings(a.companyId, linkA.id)).map((l) => [l.text, l.origin])).toEqual([["Zahlungen nach ID entprellen.", "peer"], ["Steuer pro Position runden, nicht auf die Summe.", "local"]]);

    // The other side cannot take back what it did not write.
    await expect(b.fed.removeLearning({ companyId: b.companyId, linkId: linkB.id, learningId: onB[0]!.id })).rejects.toMatchObject({ status: 403 });
    await a.fed.removeLearning({ companyId: a.companyId, linkId: linkA.id, learningId: added[0]!.id });
    await a.fed.deliverDue();
    expect((await b.fed.learnings(b.companyId, linkB.id)).map((l) => l.text)).toEqual(["Zahlungen nach ID entprellen."]);

    // Learnings are knowledge, not messages: nobody is woken, no task is made.
    const tasksOnB = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    expect(tasksOnB).toHaveLength(0);
    await expect(a.fed.addLearnings({ companyId: a.companyId, projectId: a.projectId, text: "x".repeat(501), author: { agentId: null, userId: null, name: "A" } })).rejects.toMatchObject({ status: 422 });
  });

  it("in its own task the asker's later comments stay home unless they answer or mention", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Eigene Aufgabe", assigneeAgentId: a.ceoId }).returning();
    const say = async (body: string, actor: { agentId?: string; userId?: string }, extra: Partial<typeof issueComments.$inferInsert> = {}) => {
      const [row] = await db.insert(issueComments).values({ companyId: a.companyId, issueId: task!.id, body, authorAgentId: actor.agentId ?? null, authorUserId: actor.userId ?? null, ...extra }).returning();
      await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: row!.id });
      await a.fed.deliverDue();
    };
    await say(`[@LAB · Paul](agent://${paulHere}) Ist 4711 bezahlt?`, { agentId: a.ceoId });
    await say("Ich warte auf Paul.", { agentId: a.ceoId });
    const [there] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    expect((await commentsOf(there!.id)).map((c) => c.body)).toEqual(["@LAB · Paul Ist 4711 bezahlt?"]);

    // In the conversation issue Paul answers without a mention; a progress line goes too.
    for (const body of ["Ich schaue nach.", "Ja, am 3.12."]) {
      const answer = await comment(there!.id, body, { agentId: b.ceoId });
      await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: answer.id });
      await b.fed.deliverDue();
    }
    expect((await commentsOf(task!.id)).filter((c) => c.authorAgentId === paulHere).map((c) => c.body)).toEqual(["Ich schaue nach.", "Ja, am 3.12."]);

    await say("Danke, trage ich ein.", { agentId: a.ceoId });
    await say("finished", { agentId: a.ceoId });
    await say("Lena, bitte auch im Kassenbuch.", { userId: "vincent" });
    await say("Paperclip retried the run.", { agentId: a.ceoId }, { presentation: { kind: "system_notice", tone: "info", detailsDefaultOpen: false } });
    await say(`[@LAB · Paul](agent://${paulHere}) Noch eine: 4712?`, { agentId: a.ceoId });
    expect((await commentsOf(there!.id)).map((c) => c.body)).toEqual([
      "@LAB · Paul Ist 4711 bezahlt?",
      "Ich schaue nach.",
      "Ja, am 3.12.",
      "Danke, trage ich ein.",
      "@LAB · Paul Noch eine: 4712?",
    ]);
  });

  it("never forwards Paperclip's own notices, not even in the conversation issue", async () => {
    const { a, b, linkA } = await pair();
    const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA.id, remoteAgentId: linkA.peerAgents[0]!.id, userId: null });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Hinweise", assigneeAgentId: a.ceoId }).returning();
    const asked = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) Hallo`, { agentId: a.ceoId });
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: asked.id });
    await a.fed.deliverDue();
    const [there] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
    const [notice] = await db.insert(issueComments).values({ companyId: b.companyId, issueId: there!.id, body: "Paperclip exhausted the bounded repair", authorAgentId: b.ceoId, presentation: { kind: "system_notice", tone: "warning", detailsDefaultOpen: false } }).returning();
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: notice!.id });
    const [system] = await db.insert(issueComments).values({ companyId: b.companyId, issueId: there!.id, body: "Run failed" }).returning();
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: system!.id });
    await b.fed.deliverDue();
    expect((await commentsOf(task!.id)).map((c) => c.body)).toEqual([`[@LAB · Paul](agent://${paulHere}) Hallo`]);
  });

  describe("a Paperclip behind a firewall", () => {
    async function ask(a: Side, linkAId: string, remoteAgentId: string, text: string) {
      const paulHere = await a.fed.addColleague({ companyId: a.companyId, linkId: linkAId, remoteAgentId, userId: null });
      const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Hinter der Firewall", assigneeAgentId: a.ceoId }).returning();
      const asked = await comment(task!.id, `[@LAB · Paul](agent://${paulHere}) ${text}`, { agentId: a.ceoId });
      await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: asked.id });
      return { task: task!, paulHere };
    }

    it("pairs, then fetches messages itself and acknowledges them on the next fetch", async () => {
      const { a, b, linkA, linkB } = await pair({ bUnreachable: true });
      expect(linkA.reachability).toBe("peer_pulls");
      expect(linkB.reachability).toBe("self_pulls");

      const { task } = await ask(a, linkA.id, linkA.peerAgents[0]!.id, "Kannst du das prüfen?");
      posted.length = 0;
      await a.fed.deliverDue();
      expect(posted).toEqual([]);
      expect(await a.fed.nextDueAt()).toBeNull();

      expect(await b.fed.pullOnce(linkB.id)).toMatchObject({ outcome: "received", messages: 1 });
      const [there] = await db.select().from(issues).where(eq(issues.companyId, b.companyId));
      expect((await commentsOf(there!.id))[0]!.body).toContain("Kannst du das prüfen?");
      const [offered] = await db.select().from(federationMessages).where(and(eq(federationMessages.linkId, linkA.id), eq(federationMessages.kind, "message")));
      expect(offered!.status).toBe("pending");

      // The answer goes the normal way: the reachable side is pushed to.
      const answer = await comment(there!.id, "Erledigt.", { agentId: b.ceoId });
      await b.fed.onCommentCreated({ companyId: b.companyId, issueId: there!.id, commentId: answer.id });
      await b.fed.deliverDue();
      expect((await commentsOf(task.id)).at(-1)!.body).toBe("Erledigt.");

      expect(await b.fed.pullOnce(linkB.id)).toMatchObject({ outcome: "empty" });
      const [acked] = await db.select().from(federationMessages).where(and(eq(federationMessages.linkId, linkA.id), eq(federationMessages.id, offered!.id)));
      expect(acked!.status).toBe("delivered");
      // Offered again only if never acknowledged: nothing came twice.
      expect(await commentsOf(there!.id)).toHaveLength(2);
    });

    it("joins without an address and never gets probed", async () => {
      const { linkA, linkB } = await pair({ bAddress: "" });
      expect(linkB.reachability).toBe("self_pulls");
      expect(linkB.selfUrl).toBe("");
      expect(linkA.reachability).toBe("peer_pulls");
      expect(posted.some((p) => p.endsWith("/hello"))).toBe(false);
    });

    it("answers a held fetch as soon as a message is queued", async () => {
      const { a, b, linkA, linkB } = await pair({ bUnreachable: true, pullHoldMs: 10_000 });
      const started = Date.now();
      const pulling = b.fed.pullOnce(linkB.id);
      await new Promise((resolve) => setTimeout(resolve, 100));
      await ask(a, linkA.id, linkA.peerAgents[0]!.id, "Jetzt?");
      expect(await pulling).toMatchObject({ outcome: "received", messages: 1 });
      expect(Date.now() - started).toBeLessThan(3_000);
    });

    it("a paused side leaves messages with the sender and gets them after resume", async () => {
      const { a, b, linkA, linkB } = await pair({ bUnreachable: true });
      await db.update(federationLinks).set({ status: "paused" }).where(eq(federationLinks.id, linkB.id));
      await ask(a, linkA.id, linkA.peerAgents[0]!.id, "Noch da?");
      expect(await b.fed.pullOnce(linkB.id)).toMatchObject({ outcome: "received", messages: 0 });
      expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(0);

      await b.fed.updateLink({ companyId: b.companyId, linkId: linkB.id, userId: null, status: "active" });
      await b.fed.deliverDue();
      await b.fed.pullOnce(linkB.id);
      expect(await db.select().from(issues).where(eq(issues.companyId, b.companyId))).toHaveLength(1);
    });

    it("switches the other side to fetching when a side starts to fetch", async () => {
      const { a, b, linkA, linkB } = await pair();
      expect(linkA.reachability).toBe("push");
      await b.fed.updateLink({ companyId: b.companyId, linkId: linkB.id, userId: null, reachability: "self_pulls" });
      await b.fed.pullOnce(linkB.id);
      const [after] = await db.select().from(federationLinks).where(eq(federationLinks.id, linkA.id));
      expect(after!.reachability).toBe("peer_pulls");
      expect(a).toBeTruthy();
    });

    it("refuses a replayed fetch and stops when the link is gone", async () => {
      const { a, b, linkA, linkB } = await pair({ bUnreachable: true });
      await b.fed.pullOnce(linkB.id);
      const replay = lastPull!;
      await expect(a.fed.handlePull(replay.headers, replay.body)).rejects.toMatchObject({ status: 401 });
      await a.fed.removeLink({ companyId: a.companyId, linkId: linkA.id, userId: null });
      expect(await b.fed.pullOnce(linkB.id)).toMatchObject({ outcome: "received" });
      const [gone] = await db.select().from(federationLinks).where(eq(federationLinks.id, linkB.id));
      expect(gone!.status).toBe("removed");
      expect(await b.fed.pullOnce(linkB.id)).toMatchObject({ outcome: "stopped" });
    });
  });
});
