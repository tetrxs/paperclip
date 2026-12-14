import { Router } from "express";
import { eq } from "drizzle-orm";
import { executionWorkspaces, issues, type Db } from "@paperclipai/db";
import { readRemoteWorkspaceAuthority } from "@paperclipai/shared";
import { badRequest, conflict, forbidden, unprocessable } from "../errors.js";
import { accessService } from "../services/access.js";
import { logActivity } from "../services/activity-log.js";
import { authorizationDeniedDetails } from "../services/authorization.js";
import { backgroundJobsFor } from "../services/background-jobs.js";
import { clampTimeoutSec } from "../modules/background-jobs/index.js";
import { getAccessibleResource, getActorInfo } from "./authz.js";

const CLOSED_STATUSES = new Set(["done", "cancelled"]);
const MAX_COMMAND_LENGTH = 8000;

/**
 * Background jobs of a task: the assignee agent starts a long command and ends
 * its run; the job's end wakes the assignee with exit code and output.
 */
export function issueBackgroundJobRoutes(db: Db, opts: { pluginWorkerManager?: unknown } = {}) {
  const router = Router();
  const access = accessService(db);

  async function loadIssue(id: string) {
    const [row] = await db.select({
      id: issues.id, companyId: issues.companyId, status: issues.status,
      assigneeAgentId: issues.assigneeAgentId, executionWorkspaceId: issues.executionWorkspaceId,
    }).from(issues).where(eq(issues.id, id));
    return row ?? null;
  }

  router.get("/issues/:id/background-jobs", async (req, res) => {
    const issue = await getAccessibleResource(req, res, loadIssue(req.params.id as string), "Issue not found");
    if (!issue) return;
    res.json(await backgroundJobsFor(db, opts).listForIssue(issue.id));
  });

  router.post("/issues/:id/background-jobs", async (req, res) => {
    const issue = await getAccessibleResource(req, res, loadIssue(req.params.id as string), "Issue not found");
    if (!issue) return;
    if (req.actor.type !== "agent" || !req.actor.agentId || req.actor.agentId !== issue.assigneeAgentId) {
      throw forbidden("Only the task's assignee agent can start a background job");
    }
    const decision = await access.decide({ actor: req.actor, action: "runtime:manage", resource: { type: "company", companyId: issue.companyId } });
    if (!decision.allowed) throw forbidden(decision.explanation, authorizationDeniedDetails(decision));
    if (CLOSED_STATUSES.has(issue.status)) throw conflict("The task is closed; reopen it before starting a job.");
    const command = typeof req.body?.command === "string" ? req.body.command.trim() : "";
    if (!command) throw badRequest("command is required");
    if (command.length > MAX_COMMAND_LENGTH) throw badRequest(`command is longer than ${MAX_COMMAND_LENGTH} characters`);

    // The job runs on this server, so only in a local workspace of the task.
    const [workspace] = issue.executionWorkspaceId
      ? await db.select({ cwd: executionWorkspaces.cwd, providerType: executionWorkspaces.providerType, metadata: executionWorkspaces.metadata })
        .from(executionWorkspaces).where(eq(executionWorkspaces.id, issue.executionWorkspaceId))
      : [];
    if (!workspace?.cwd) {
      throw unprocessable("The task has no workspace yet; run the command in your run instead.", { code: "background_job_no_workspace" });
    }
    if (workspace.providerType !== "local_fs" || readRemoteWorkspaceAuthority(workspace.metadata)) {
      throw unprocessable("Background jobs run only in a local workspace; run the command in your run instead.", { code: "background_job_remote_workspace" });
    }

    const actor = getActorInfo(req);
    const job = await backgroundJobsFor(db, opts).start({
      companyId: issue.companyId,
      issueId: issue.id,
      agentId: req.actor.agentId,
      startedByRunId: actor.runId,
      command,
      cwd: workspace.cwd,
      timeoutSec: clampTimeoutSec(req.body?.timeoutSec),
    });
    await logActivity(db, {
      companyId: issue.companyId, actorType: actor.actorType, actorId: actor.actorId,
      agentId: actor.agentId, runId: actor.runId,
      action: "issue.background_job_started", entityType: "issue", entityId: issue.id,
      details: { jobId: job.id, command, status: job.status, timeoutSec: job.timeoutSec },
    });
    res.status(201).json(job);
  });

  return router;
}
