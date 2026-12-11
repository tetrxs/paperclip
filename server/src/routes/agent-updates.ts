import { Router } from "express";
import type { Db } from "@paperclipai/db";
import { assertCompanyAccess } from "./authz.js";
import { agentUpdatesService } from "../services/agent-updates.js";

export function agentUpdateRoutes(db: Db) {
  const router = Router();
  const svc = agentUpdatesService(db);

  router.get("/companies/:companyId/agent-updates", async (req, res) => {
    const companyId = req.params.companyId as string;
    assertCompanyAccess(req, companyId);
    if (req.actor.type !== "board" || !req.actor.userId) {
      res.status(403).json({ error: "Board user context required" });
      return;
    }
    res.json(await svc.list(companyId, req.actor.userId));
  });

  return router;
}
