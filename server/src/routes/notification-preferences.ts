import { Router, type Request, type Response } from "express";
import { z } from "zod";
import type { Db } from "@paperclipai/db";
import { validate } from "../middleware/validate.js";
import { createBoardNotifyStore } from "../modules/board-notify/index.js";
import { assertBoard, assertCompanyAccess } from "./authz.js";

const updateSchema = z.object({
  approval_needed: z.boolean().optional(),
  issue_blocked: z.boolean().optional(),
  issue_done: z.boolean().optional(),
  run_failed: z.boolean().optional(),
}).strict();

function requireBoardUserId(req: Request, res: Response): string | null {
  assertBoard(req);
  if (!req.actor.userId) {
    res.status(403).json({ error: "Board user context required" });
    return null;
  }
  return req.actor.userId;
}

/** A person's own switches for messages outside Paperclip, per company. */
export function notificationPreferenceRoutes(db: Db) {
  const router = Router();
  const store = createBoardNotifyStore(db);

  async function describe(companyId: string, userId: string) {
    const [preferences, target] = await Promise.all([store.readPreferences(companyId, userId), store.resolveTarget(companyId, userId)]);
    return { preferences, delivery: { channel: "discord_dm" as const, linked: !!target, handle: target?.handle ?? null } };
  }

  router.get("/companies/:companyId/notification-preferences/me", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const userId = requireBoardUserId(req, res);
    if (!userId) return;
    res.json(await describe(companyId, userId));
  });

  router.put("/companies/:companyId/notification-preferences/me", validate(updateSchema), async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    const userId = requireBoardUserId(req, res);
    if (!userId) return;
    await store.writePreferences(companyId, userId, req.body);
    res.json(await describe(companyId, userId));
  });

  return router;
}
