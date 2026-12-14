import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { agents, companies, createDb, federationLinks, issueComments, issues, projects } from "@paperclipai/db";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import { createFederation, type FederationHost, type FederationUseCases } from "../modules/federation/index.js";
import { createFederationHost } from "../services/federation-host.js";
import { createFederationPuller } from "../services/federation-puller.js";
import { createFederationRelay, type FederationRelay } from "../services/federation-relay.js";
import { createFederationRelayMailbox } from "../services/federation-relay-mailbox.js";

const support = await getEmbeddedPostgresTestSupport();
const describeEmbeddedPostgres = support.supported ? describe : describe.skip;

async function waitFor<T>(read: () => Promise<T | null | undefined>, timeoutMs = 15_000): Promise<T> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const value = await read();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("timed out");
}

// V2: two Paperclips that nobody can reach. Both reach a relay from the
// inside; the inviting side gets its requests from a mailbox there, the
// joining side fetches its messages through that mailbox. Real HTTP.
describeEmbeddedPostgres("federation through a relay, both sides unreachable", () => {
  let db!: ReturnType<typeof createDb>;
  let tempDb: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>> | null = null;
  let relay: FederationRelay;
  let relayServer: Server;
  let relayUrl: string;
  const stops: Array<() => void> = [];

  beforeAll(async () => {
    tempDb = await startEmbeddedPostgresTestDatabase("paperclip-federation-relay-");
    db = createDb(tempDb.connectionString);
  }, 30_000);
  afterAll(async () => {
    await db?.$client.end({ timeout: 1 });
    await tempDb?.cleanup();
  });
  beforeEach(async () => {
    await db.execute(sql`TRUNCATE TABLE companies CASCADE`);
    relay = createFederationRelay({ pollHoldMs: 500, offlineAfterMs: 1_000 });
    relayServer = createServer((req, res) => {
      if (!relay.handle(req, res)) { res.statusCode = 404; res.end(); }
    });
    await new Promise<void>((resolve) => relayServer.listen(0, "127.0.0.1", resolve));
    relayUrl = `http://127.0.0.1:${(relayServer.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    for (const stop of stops.splice(0)) stop();
    relay.stop();
    relayServer.closeAllConnections();
    await new Promise<void>((resolve) => relayServer.close(() => resolve()));
  });

  type Side = { companyId: string; projectId: string; ceoId: string; fed: FederationUseCases; wakes: string[] };

  async function side(name: string, prefix: string, ceoName: string, options: { publicBaseUrl?: string; fallbackRelay?: boolean } = {}): Promise<Side> {
    const companyId = randomUUID();
    await db.insert(companies).values({ id: companyId, name, issuePrefix: prefix });
    const [project] = await db.insert(projects).values({ companyId, name: `${name} Shop` }).returning();
    const [ceo] = await db.insert(agents).values({ companyId, name: ceoName, role: "ceo" }).returning();
    const wakes: string[] = [];
    let fed: FederationUseCases | null = null;
    const puller = { reconcile: () => Promise.resolve() } as { reconcile: () => Promise<void> };
    const mailbox = { reconcile: () => Promise.resolve() } as { reconcile: () => Promise<void> };
    const real = createFederationHost(db, {
      wakeup: async (_agentId, options) => { wakes.push(String((options.payload as { issueId: string }).issueId)); },
      linksChanged: () => { void puller.reconcile(); void mailbox.reconcile(); },
    });
    const host: FederationHost = {
      ...real,
      seal: (s) => `sealed:${s}`,
      unseal: (s) => s.slice("sealed:".length),
      // Deliver right away instead of through the work queue.
      notifyOutbox: () => { setTimeout(() => void fed?.deliverDue(), 10); },
    };
    fed = createFederation(db, host, { pullHoldMs: 1_000, publicBaseUrl: options.publicBaseUrl, fallbackRelayUrl: options.fallbackRelay ? relayUrl : null });
    const realPuller = createFederationPuller(fed);
    const realMailbox = createFederationRelayMailbox(fed);
    puller.reconcile = () => realPuller.reconcile();
    mailbox.reconcile = () => realMailbox.reconcile();
    stops.push(() => realPuller.stop(), () => realMailbox.stop());
    return { companyId, projectId: project!.id, ceoId: ceo!.id, fed, wakes };
  }

  it("pairs, carries a question and brings the answer back", async () => {
    const a = await side("Agentur Berg", "AB", "Lena");
    const b = await side("Labor", "LAB", "Paul");

    // A cannot be reached: its address is a mailbox at the relay.
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", relayUrl, userId: "vincent" });
    expect(invite.link.selfUrl).toMatch(new RegExp(`^${relayUrl}/relay/v1/to/[A-Za-z0-9_-]{24}$`));
    await waitFor(async () => relay.stats().mailboxes === 1);

    // B cannot be reached either: it joins without an address and fetches through the relay.
    const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, selfUrl: "", userId: "partner" });
    expect(linkB.peerUrl).toBe(invite.link.selfUrl);
    expect(linkB.reachability).toBe("self_pulls");
    const [linkA] = await db.select().from(federationLinks).where(eq(federationLinks.id, invite.link.id));
    expect(linkA!.status).toBe("active");

    // Lena asks Paul.
    const paulOnA = await a.fed.addColleague({ companyId: a.companyId, linkId: linkA!.id, remoteAgentId: linkA!.peerAgents[0]!.id, userId: "vincent" });
    const [task] = await db.insert(issues).values({ companyId: a.companyId, projectId: a.projectId, title: "Rechnung 4711", assigneeAgentId: a.ceoId, identifier: "AB-1" }).returning();
    const [question] = await db.insert(issueComments).values({
      companyId: a.companyId, issueId: task!.id, authorAgentId: a.ceoId, body: `[@AB · Paul](agent://${paulOnA}) Ist 4711 bezahlt?`,
    }).returning();
    await a.fed.onCommentCreated({ companyId: a.companyId, issueId: task!.id, commentId: question!.id });

    const conversation = await waitFor(async () => (await db.select().from(issues).where(eq(issues.companyId, b.companyId)))[0]);
    expect(conversation.title).toBe("AB · Rechnung 4711");
    await waitFor(async () => b.wakes.includes(conversation.id));

    // Paul answers: B pushes to A's address, which is the relay mailbox.
    const [answer] = await db.insert(issueComments).values({
      companyId: b.companyId, issueId: conversation.id, authorAgentId: b.ceoId, body: "Ja, am 3.12. bezahlt.",
    }).returning();
    await b.fed.onCommentCreated({ companyId: b.companyId, issueId: conversation.id, commentId: answer!.id });
    const back = await waitFor(async () => (await db.select().from(issueComments).where(eq(issueComments.issueId, task!.id)))
      .find((c) => c.body === "Ja, am 3.12. bezahlt."));
    expect(back.authorAgentId).toBe(paulOnA);
    await waitFor(async () => a.wakes.includes(task!.id));
  }, 60_000);

  it("one code without any choice: the direct address is dead, the other side comes in through the relay", async () => {
    const a = await side("Agentur Berg", "AB", "Lena", { publicBaseUrl: "http://127.0.0.1:9", fallbackRelay: true });
    const b = await side("Labor", "LAB", "Paul", { publicBaseUrl: "http://127.0.0.1:9" });
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, userId: "vincent" });
    expect(invite.link.selfUrl).toBe("http://127.0.0.1:9");
    await waitFor(async () => relay.stats().mailboxes === 1);
    const started = Date.now();
    const linkB = await b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, userId: "partner" });
    expect(linkB.peerUrl.startsWith(`${relayUrl}/relay/v1/to/`)).toBe(true);
    expect(linkB.reachability).toBe("self_pulls"); // A could not reach B's address either
    expect(Date.now() - started).toBeLessThan(12_000);
    const [linkA] = await db.select().from(federationLinks).where(eq(federationLinks.id, invite.link.id));
    expect(linkA!.selfUrl).toBe(linkB.peerUrl);
    expect(linkA!.reachability).toBe("peer_pulls");
  }, 60_000);

  it("names the relay when it cannot be reached", async () => {
    const a = await side("Agentur Berg", "AB", "Lena");
    const b = await side("Labor", "LAB", "Paul");
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", relayUrl: "http://127.0.0.1:9", userId: "vincent" });
    await expect(b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, selfUrl: "", userId: "partner" }))
      .rejects.toMatchObject({ code: "relay_unreachable", message: expect.stringContaining("http://127.0.0.1:9") });
  }, 30_000);

  it("a relayed side that is offline is reported at once, not after a long wait", async () => {
    const a = await side("Agentur Berg", "AB", "Lena");
    const b = await side("Labor", "LAB", "Paul");
    const invite = await a.fed.createInvite({ companyId: a.companyId, projectId: a.projectId, selfUrl: "", relayUrl, userId: "vincent" });
    for (const stop of stops.splice(0)) stop(); // A goes offline before B joins
    const started = Date.now();
    await expect(b.fed.redeemInvite({ companyId: b.companyId, projectId: b.projectId, code: invite.code, selfUrl: "", userId: "partner" }))
      .rejects.toMatchObject({ code: "peer_refused" });
    expect(Date.now() - started).toBeLessThan(3_000);
  }, 30_000);
});
