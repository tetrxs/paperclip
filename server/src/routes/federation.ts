import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { FederationError, type FederationUseCases, type PairRequest } from "../modules/federation/index.js";
import { assertBoard, assertBoardOrAgent, assertCompanyAccess } from "./authz.js";

// Both optional: Paperclip uses the address it knows and the relay it has set up.
// relayUrl alone: this Paperclip cannot be reached and comes in only through that relay.
const inviteSchema = z.object({ selfUrl: z.string().trim().max(300).optional(), relayUrl: z.string().trim().max(300).optional() });
// selfUrl empty: this Paperclip cannot be reached from outside and fetches its messages.
// Not given: the address Paperclip knows; the other side checks it.
const redeemSchema = z.object({ code: z.string().trim().min(1).max(4000), selfUrl: z.string().trim().max(300).optional() });
const updateSchema = z.object({
  name: z.string().max(80).optional(),
  shortCode: z.string().max(6).optional(),
  status: z.enum(["active", "paused"]).optional(),
  sharedAgentIds: z.array(z.string().uuid()).max(200).optional(),
  reachability: z.enum(["push", "self_pulls"]).optional(),
  selfUrl: z.string().trim().max(300).optional(),
});
const colleagueSchema = z.object({ remoteAgentId: z.string().uuid() });
const renameSchema = z.object({ name: z.string().trim().min(1).max(80) });
const learningSchema = z.object({ text: z.string().trim().min(1).max(500), linkId: z.string().uuid().optional() });

function send(res: Response, error: unknown) {
  if (error instanceof FederationError) {
    res.status(error.status).json({ error: error.message, code: error.code });
    return true;
  }
  return false;
}

function parse<T>(schema: z.ZodType<T>, req: Request, res: Response): T | null {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    res.status(400).json({ error: "Invalid request", details: result.error.issues });
    return null;
  }
  return result.data;
}

function boardUser(req: Request, companyId: string) {
  assertCompanyAccess(req, companyId);
  assertBoard(req);
  return req.actor.type === "board" ? req.actor.userId ?? null : null;
}

/** Wire format of a link for the board: never the keys or the invite hash. */
function presentLink(link: Awaited<ReturnType<FederationUseCases["overview"]>>[number]["link"]) {
  return {
    id: link.id,
    projectId: link.projectId,
    name: link.name,
    shortCode: link.shortCode,
    status: link.status,
    peerStatus: link.peerStatus,
    selfUrl: link.selfUrl,
    peerUrl: link.peerUrl,
    peerCompanyName: link.peerCompanyName,
    peerProjectName: link.peerProjectName,
    sharedAgentIds: link.sharedAgentIds,
    peerAgents: link.peerAgents,
    reachability: link.reachability,
    inviteExpiresAt: link.inviteExpiresAt,
    lastContactAt: link.lastContactAt,
    lastError: link.lastError,
    createdAt: link.createdAt,
  };
}

function presentLearning(l: Awaited<ReturnType<FederationUseCases["learnings"]>>[number]) {
  return { id: l.id, linkId: l.linkId, origin: l.origin, text: l.text, authorName: l.authorName, authorAgentId: l.authorAgentId, createdAt: l.createdAt };
}

/**
 * The two server-to-server endpoints. They carry their own proof: the pair
 * call the one-time invite secret, the exchange call an Ed25519 signature
 * over the exact request bytes.
 */
export function federationPublicRoutes(federation: FederationUseCases) {
  const router = Router();
  router.post("/api/federation/v1/pair", async (req, res) => {
    try {
      res.json(await federation.handlePair(req.body as PairRequest));
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });
  // Lets the inviting side check, while pairing, whether it can reach the other one.
  router.post("/api/federation/v1/hello", (_req, res) => {
    res.json({ paperclip: "federation-v1" });
  });
  // A side behind a firewall fetches its messages; the request is held while nothing waits.
  router.post("/api/federation/v1/pull", async (req, res) => {
    const raw = (req as { rawBody?: Buffer }).rawBody;
    if (!raw) {
      res.status(400).json({ error: "Send the fetch as application/json" });
      return;
    }
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    try {
      const result = await federation.handlePull(req.headers as Record<string, unknown>, raw.toString("utf8"), controller.signal);
      if (!res.writableEnded && !controller.signal.aborted) res.json(result);
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });
  router.post("/api/federation/v1/exchange", async (req, res) => {
    const raw = (req as { rawBody?: Buffer }).rawBody;
    if (!raw) {
      res.status(400).json({ error: "Send the messages as application/json" });
      return;
    }
    try {
      res.json(await federation.handleExchange(req.headers as Record<string, unknown>, raw.toString("utf8")));
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });
  return router;
}

/** Board routes: pair projects, choose who is shared, manage colleagues. */
export function federationRoutes(federation: FederationUseCases, opts: { publicBaseUrl: string | null }) {
  const router = Router();

  router.get("/companies/:companyId/federation", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const projectId = typeof req.query.projectId === "string" ? req.query.projectId : undefined;
    const entries = await federation.overview(companyId, projectId);
    res.json({
      suggestedSelfUrl: opts.publicBaseUrl,
      links: entries.map((entry) => ({
        ...entry,
        link: presentLink(entry.link),
        sharedAgents: entry.sharedAgents.map((a) => ({ id: a.id, name: a.name, title: a.title, role: a.role, icon: a.icon })),
        recent: entry.recent.map((m) => ({
          id: m.id, direction: m.direction, kind: m.kind, status: m.status, createdAt: m.createdAt, deliveredAt: m.deliveredAt,
          fromAgentId: m.fromAgentId, toAgentId: m.toAgentId, preview: (m.body.text ?? m.body.learning?.text ?? "").slice(0, 140), fromName: m.body.fromName ?? null,
          attachments: (m.body.attachments ?? []).length, lastError: m.lastError,
        })),
        learnings: entry.learnings.map(presentLearning),
      })),
    });
  });

  router.post("/companies/:companyId/projects/:projectId/federation/invites", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    const body = parse(inviteSchema, req, res);
    if (!body) return;
    try {
      const { link, code } = await federation.createInvite({ companyId, projectId: req.params.projectId as string, selfUrl: body.selfUrl, relayUrl: body.relayUrl, userId });
      res.status(201).json({ code, expiresAt: link.inviteExpiresAt, linkId: link.id });
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.post("/companies/:companyId/projects/:projectId/federation/redeem", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    const body = parse(redeemSchema, req, res);
    if (!body) return;
    try {
      const link = await federation.redeemInvite({ companyId, projectId: req.params.projectId as string, code: body.code, selfUrl: body.selfUrl, userId });
      res.status(201).json(presentLink(link));
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.patch("/companies/:companyId/federation/links/:linkId", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    const body = parse(updateSchema, req, res);
    if (!body) return;
    try {
      res.json(presentLink(await federation.updateLink({ companyId, linkId: req.params.linkId as string, userId, ...body })));
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.delete("/companies/:companyId/federation/links/:linkId", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    try {
      await federation.removeLink({ companyId, linkId: req.params.linkId as string, userId });
      res.status(204).end();
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.post("/companies/:companyId/federation/links/:linkId/colleagues", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    const body = parse(colleagueSchema, req, res);
    if (!body) return;
    try {
      const agentId = await federation.addColleague({ companyId, linkId: req.params.linkId as string, remoteAgentId: body.remoteAgentId, userId });
      res.status(201).json({ agentId });
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.patch("/companies/:companyId/federation/colleagues/:agentId", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    const body = parse(renameSchema, req, res);
    if (!body) return;
    try {
      await federation.renameColleague({ companyId, agentId: req.params.agentId as string, name: body.name, userId });
      res.status(204).end();
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.delete("/companies/:companyId/federation/colleagues/:agentId", async (req, res) => {
    const companyId = req.params.companyId as string;
    const userId = boardUser(req, companyId);
    try {
      await federation.removeColleague({ companyId, agentId: req.params.agentId as string, userId });
      res.status(204).end();
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  // Learnings: people and agents of the company share them with the project's partners.
  router.get("/companies/:companyId/federation/links/:linkId/learnings", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    try {
      res.json({ learnings: (await federation.learnings(companyId, req.params.linkId as string)).map(presentLearning) });
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.post("/companies/:companyId/projects/:projectId/federation/learnings", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    assertBoardOrAgent(req);
    const body = parse(learningSchema, req, res);
    if (!body) return;
    const agentId = req.actor.type === "agent" ? req.actor.agentId ?? null : null;
    const userId = req.actor.type === "board" ? req.actor.userId ?? null : null;
    try {
      const added = await federation.addLearnings({ companyId, projectId: req.params.projectId as string, linkId: body.linkId, text: body.text,
        author: { agentId, userId, name: agentId ? null : req.actor.userName ?? "Board" } });
      res.status(201).json({ learnings: added.map(presentLearning) });
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  router.delete("/companies/:companyId/federation/links/:linkId/learnings/:learningId", async (req, res) => {
    const companyId = req.params.companyId as string;
    boardUser(req, companyId);
    try {
      await federation.removeLearning({ companyId, linkId: req.params.linkId as string, learningId: req.params.learningId as string });
      res.status(204).end();
    } catch (error) {
      if (!send(res, error)) throw error;
    }
  });

  return router;
}
