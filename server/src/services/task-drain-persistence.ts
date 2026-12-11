import fs from "node:fs";
import path from "node:path";
import { resolvePaperclipInstanceRoot } from "../home-paths.js";
import { readOperatorTaskDrain, subscribeTaskDrainChanges, type TaskDrainState } from "./task-admission.js";

// Maintenance mode lives in process memory. This keeps an operator's drain in
// a small file in the instance root, so a restart (for a deploy, say) comes
// back still drained instead of starting every held run at once. Idle-sleep
// drains belong to one process and are not persisted.

export const TASK_DRAIN_STATE_FILENAME = "task-drain.json";

export function resolveTaskDrainStatePath(homeDir?: string) {
  return path.join(resolvePaperclipInstanceRoot({ homeDir }), TASK_DRAIN_STATE_FILENAME);
}

function removeQuietly(filePath: string) {
  try { fs.rmSync(filePath, { force: true }); } catch { /* best effort */ }
}

function writeAtomic(filePath: string, value: unknown) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(value)}\n`, "utf8");
  fs.renameSync(tempPath, filePath);
}

export function persistTaskDrainChanges(filePath: string): () => void {
  // Unknown until the first change: a drain restored at startup has a file on
  // disk although nothing was written in this process.
  let last: string | null | undefined;
  return subscribeTaskDrainChanges(() => {
    const drain = readOperatorTaskDrain(new Date());
    const persistable = drain && !drain.ownerId ? drain : null;
    const next = persistable
      ? JSON.stringify({ startedAt: persistable.startedAt.toISOString(), expiresAt: persistable.expiresAt?.toISOString() ?? null })
      : null;
    if (next === last) return;
    try {
      if (next) writeAtomic(filePath, JSON.parse(next));
      else removeQuietly(filePath);
      last = next;
    } catch (error) {
      process.emitWarning(`Could not persist maintenance mode: ${String(error)}`);
    }
  });
}

export function loadPersistedTaskDrain(filePath: string, now: Date): TaskDrainState | null {
  let raw: string;
  try { raw = fs.readFileSync(filePath, "utf8"); } catch { return null; }
  try {
    const parsed = JSON.parse(raw) as { startedAt?: unknown; expiresAt?: unknown };
    const startedAt = typeof parsed.startedAt === "string" ? new Date(parsed.startedAt) : null;
    const expiresAt = typeof parsed.expiresAt === "string" ? new Date(parsed.expiresAt) : null;
    if (!startedAt || Number.isNaN(startedAt.getTime())) throw new Error("invalid startedAt");
    if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime())) {
      removeQuietly(filePath);
      return null;
    }
    return { startedAt, expiresAt };
  } catch {
    removeQuietly(filePath);
    return null;
  }
}
