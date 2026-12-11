/**
 * Actions a person can take on a result that lives outside Paperclip (M5
 * result cards): merge a pull request, publish a scheduled post now, and so on.
 *
 * There is no new table. A work product's metadata may carry:
 * - `actions`: actions the agent offers, `[{ key, label, input? }]`;
 * - `scheduledAt`: when the result goes live (ISO time);
 * - `pendingAction`: what a person asked for and nobody has answered yet;
 * - `lastAction`: how the last request ended (`done` or `failed`, with a message).
 * An open, non-draft pull request offers "Merge" without declaring it.
 *
 * Paperclip does not carry out the action itself: it wakes the agent that
 * produced the result, which has the connection to the outside tool, and the
 * agent reports back by updating the work product. That way one route serves
 * every kind of work without platform specific code.
 */

export interface WorkProductAction {
  key: string;
  label: string;
  /** "note": the person may add a short note, e.g. a new time for "Reschedule". */
  input?: "note";
}

export interface WorkProductPendingAction {
  key: string;
  label: string;
  requestedAt: string;
  agentId?: string | null;
  note?: string | null;
}

export interface WorkProductLastAction {
  key: string;
  outcome: "done" | "failed";
  message?: string | null;
  at?: string | null;
}

/** A request older than this no longer blocks a new one (the run may have died). */
export const WORK_PRODUCT_PENDING_ACTION_TTL_MS = 15 * 60 * 1000;
export const WORK_PRODUCT_ACTION_NOTE_MAX = 500;

const ACTION_KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;
const LABEL_MAX = 40;

type Metadata = Record<string, unknown> | null | undefined;

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown, max: number): string | null {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
}

function isoTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function workProductPendingAction(metadata: Metadata, _now: number = Date.now()): WorkProductPendingAction | null {
  const pending = record(metadata?.pendingAction);
  if (!pending) return null;
  const key = typeof pending.key === "string" && ACTION_KEY_RE.test(pending.key) ? pending.key : null;
  const label = text(pending.label, LABEL_MAX);
  const requestedAt = typeof pending.requestedAt === "string" && Number.isFinite(Date.parse(pending.requestedAt))
    ? pending.requestedAt
    : null;
  if (!key || !label || !requestedAt) return null;
  return {
    key,
    label,
    requestedAt,
    ...(pending.agentId !== undefined ? { agentId: typeof pending.agentId === "string" ? pending.agentId : null } : {}),
    ...(pending.note !== undefined ? { note: text(pending.note, WORK_PRODUCT_ACTION_NOTE_MAX) } : {}),
  };
}

export function isWorkProductActionPending(metadata: Metadata, now: number = Date.now()): boolean {
  const pending = workProductPendingAction(metadata, now);
  return Boolean(pending && now - Date.parse(pending.requestedAt) < WORK_PRODUCT_PENDING_ACTION_TTL_MS);
}

export function workProductLastAction(metadata: Metadata): WorkProductLastAction | null {
  const last = record(metadata?.lastAction);
  if (!last) return null;
  const key = typeof last.key === "string" && ACTION_KEY_RE.test(last.key) ? last.key : null;
  const outcome = last.outcome === "done" || last.outcome === "failed" ? last.outcome : null;
  if (!key || !outcome) return null;
  return {
    key,
    outcome,
    ...(last.message !== undefined ? { message: text(last.message, WORK_PRODUCT_ACTION_NOTE_MAX) } : {}),
    ...(last.at !== undefined ? { at: isoTime(last.at) ? (last.at as string) : null } : {}),
  };
}

export function workProductScheduledAt(metadata: Metadata): string | null {
  return isoTime(metadata?.scheduledAt);
}

export function workProductActions(
  product: { type: string; status: string; metadata: Metadata },
  now: number = Date.now(),
): WorkProductAction[] {
  if (product.status === "archived") return [];
  if (isWorkProductActionPending(product.metadata, now)) return [];
  const actions: WorkProductAction[] = [];
  const seen = new Set<string>();
  const add = (action: WorkProductAction) => {
    if (seen.has(action.key)) return;
    seen.add(action.key);
    actions.push(action);
  };
  const metadata = product.metadata ?? {};
  if (product.type === "pull_request" && metadata.state === "open" && metadata.draft !== true) {
    add({ key: "merge", label: "Merge" });
  }
  if (Array.isArray(metadata.actions)) {
    for (const entry of metadata.actions) {
      const action = record(entry);
      if (!action) continue;
      const key = typeof action.key === "string" && ACTION_KEY_RE.test(action.key) ? action.key : null;
      const label = text(action.label, LABEL_MAX);
      if (!key || !label) continue;
      add({ key, label, ...(action.input === "note" ? { input: "note" as const } : {}) });
    }
  }
  return actions;
}

export function buildWorkProductActionPrompt(input: {
  issueId: string;
  identifier: string | null;
  workProductId: string;
  title: string;
  url: string | null;
  action: WorkProductAction;
  note: string | null;
  requesterName: string;
}): string {
  const label = input.identifier ?? input.issueId;
  const report = JSON.stringify({
    metadata: {
      "...": "keep every other metadata field as it is",
      pendingAction: null,
      lastAction: { key: input.action.key, outcome: "done", message: "what happened", at: "<ISO time>" },
    },
  }, null, 2);
  return [
    `[work-product-action] issue=${input.issueId} workProduct=${input.workProductId} action=${input.action.key}`,
    `${input.requesterName} asked you to "${input.action.label}" the result "${input.title}" in ${label}.`,
    ...(input.url ? [`Result: ${input.url}`] : []),
    ...(input.note ? [`Note: ${input.note}`] : []),
    "",
    "Carry it out with the tools and access you already use for this result.",
    `When it is done or has failed, update the result with PATCH /api/work-products/${input.workProductId}:`,
    report,
    'Use outcome "failed" with a short reason when it did not work, and leave the result unchanged otherwise.',
    "If it worked, also bring the result up to date in the same PATCH: drop entries from metadata.actions that no longer apply (for example after publishing) and set metadata.scheduledAt to the new time or null.",
    `Then say in one comment on ${label} what you did (POST /api/issues/${input.issueId}/comments).`,
  ].join("\n");
}
