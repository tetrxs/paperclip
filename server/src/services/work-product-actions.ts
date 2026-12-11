import { eq } from "drizzle-orm";
import { agents, heartbeatRuns, type Db } from "@paperclipai/db";
import {
  WORK_PRODUCT_ACTION_NOTE_MAX,
  buildWorkProductActionPrompt,
  isWorkProductActionPending,
  workProductActions,
  type IssueWorkProduct,
} from "@paperclipai/shared";
import { z } from "zod";

export const workProductActionBodySchema = z.object({
  note: z.string().trim().max(WORK_PRODUCT_ACTION_NOTE_MAX).optional().nullable(),
}).strict();

type WakeFn = (agentId: string, options: {
  source: "automation";
  triggerDetail: "system";
  reason: string;
  payload: Record<string, unknown>;
  allowRunCoalescing: boolean;
  contextSnapshot: Record<string, unknown>;
  requestedByActorType: "user";
  requestedByActorId: string;
}) => Promise<{ id: string } | null | undefined>;

export type WorkProductActionResult =
  | { ok: true; workProduct: IssueWorkProduct; runId: string; agentId: string; actionLabel: string }
  | { ok: false; status: 404 | 409; error: string };

const NOT_INVOKABLE: Record<string, string> = {
  paused: "is paused",
  terminated: "has been removed",
  pending_approval: "is still waiting for approval",
};

/**
 * Carries out "a person clicked an action on a result": checks that the result
 * offers it, finds the agent that should do it (the one whose run produced the
 * result, else the task's assignee), marks the request on the result and wakes
 * that agent with a prompt that says what to do and how to report back. If the
 * wake fails nothing is marked, so the card never shows a request nobody got.
 */
export async function requestWorkProductAction(
  db: Db,
  deps: {
    wake: WakeFn;
    updateMetadata: (id: string, metadata: Record<string, unknown>) => Promise<IssueWorkProduct | null>;
  },
  input: {
    product: IssueWorkProduct;
    issue: { id: string; identifier: string | null; assigneeAgentId: string | null };
    actionKey: string;
    note: string | null;
    userId: string;
    now?: number;
  },
): Promise<WorkProductActionResult> {
  const now = input.now ?? Date.now();
  const { product, issue } = input;
  if (isWorkProductActionPending(product.metadata, now)) {
    return { ok: false, status: 409, error: "An action was already requested for this result. Wait for the agent's answer." };
  }
  const action = workProductActions(product, now).find((candidate) => candidate.key === input.actionKey);
  if (!action) return { ok: false, status: 409, error: "This action is not available for this result." };

  let agentId: string | null = null;
  if (product.createdByRunId) {
    const [run] = await db.select({ agentId: heartbeatRuns.agentId }).from(heartbeatRuns)
      .where(eq(heartbeatRuns.id, product.createdByRunId)).limit(1);
    agentId = run?.agentId ?? null;
  }
  agentId ??= issue.assigneeAgentId;
  if (!agentId) return { ok: false, status: 409, error: "No agent is responsible for this result." };
  const [agent] = await db.select({ id: agents.id, name: agents.name, status: agents.status, companyId: agents.companyId })
    .from(agents).where(eq(agents.id, agentId)).limit(1);
  if (!agent || agent.companyId !== product.companyId) {
    return { ok: false, status: 409, error: "No agent is responsible for this result." };
  }
  const blocked = NOT_INVOKABLE[agent.status];
  if (blocked) return { ok: false, status: 409, error: `${agent.name} ${blocked}, so nobody can carry this out right now.` };

  const prompt = buildWorkProductActionPrompt({
    issueId: issue.id,
    identifier: issue.identifier,
    workProductId: product.id,
    title: product.title,
    url: product.url,
    action,
    note: input.note,
    requesterName: "A board user",
  });
  // Mark first: a fast agent may answer before the wake call returns, and its
  // answer must not be overwritten by a late "pending" write.
  const updated = await deps.updateMetadata(product.id, {
    ...(product.metadata ?? {}),
    pendingAction: {
      key: action.key,
      label: action.label,
      requestedAt: new Date(now).toISOString(),
      agentId: agent.id,
      note: input.note,
      requestedByUserId: input.userId,
    },
  });
  if (!updated) return { ok: false, status: 404, error: "Work product not found" };
  let run: { id: string } | null | undefined = null;
  try {
    run = await deps.wake(agent.id, {
      source: "automation",
      triggerDetail: "system",
      reason: "work_product_action",
      payload: { prompt, workProductId: product.id, action: action.key },
      allowRunCoalescing: false,
      // Not bound to the task, like mention wakes: the task is usually done, and Paperclip
      // cancels task-bound runs on done tasks or on tasks another agent owns. The prompt
      // names the task and the result instead.
      contextSnapshot: {
        wakeReason: "work_product_action",
        paperclipAgentMessage: { text: prompt, source: "work_product_action" },
      },
      requestedByActorType: "user",
      requestedByActorId: input.userId,
    });
  } catch {
    run = null;
  }
  if (!run?.id) {
    await deps.updateMetadata(product.id, product.metadata ?? {});
    return { ok: false, status: 409, error: `Paperclip could not wake ${agent.name}. Nothing was requested; try again later.` };
  }
  return { ok: true, workProduct: updated, runId: run.id, agentId: agent.id, actionLabel: action.label };
}
