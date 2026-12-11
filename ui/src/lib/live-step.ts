import type { TranscriptEntry } from "../adapters";
import { toolActivityPresentation, type ToolFamily } from "../components/task-chat/tool-taxonomy";
import { summarizeToolInput } from "../components/task-chat/transcript-adapter";

/** One short line saying what a running agent is doing right now. */
export interface LiveStep {
  text: string;
  family: ToolFamily | "text";
}

const MAX_STEP_CHARS = 90;

function oneLine(text: string): string {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length > MAX_STEP_CHARS ? `${compact.slice(0, MAX_STEP_CHARS - 1).trimEnd()}…` : compact;
}

/**
 * The latest tool call or assistant text of a run transcript, described with
 * the provider-neutral tool vocabulary so every adapter reads the same.
 */
export function liveStepFromTranscript(entries: readonly TranscriptEntry[] | undefined | null): LiveStep | null {
  if (!entries) return null;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index];
    if (entry.kind === "tool_call") {
      const presentation = toolActivityPresentation({ name: entry.name, operation: entry.detail?.operation });
      const target = entry.detail?.subject ?? summarizeToolInput(entry.input);
      const label = presentation.sourceLabel
        ? `${presentation.sourceLabel}: ${presentation.runningLabel}`
        : presentation.runningLabel;
      return { text: oneLine(target ? `${label} · ${target}` : label), family: presentation.family };
    }
    if (entry.kind === "assistant" && entry.text.trim()) {
      return { text: oneLine(entry.text), family: "text" };
    }
  }
  return null;
}

export interface LiveStepRun {
  id: string;
  issueId?: string | null;
  status: string;
  createdAt: string;
}

const ACTIVE_RUN_STATUSES = new Set(["running", "queued"]);

/** Current step per issue, from the newest active run of that issue that has one. */
export function liveStepsByIssue(
  runs: readonly LiveStepRun[],
  transcriptByRun: ReadonlyMap<string, readonly TranscriptEntry[]>,
): Map<string, LiveStep> {
  const newestRunByIssue = new Map<string, LiveStepRun>();
  for (const run of runs) {
    if (!run.issueId || !ACTIVE_RUN_STATUSES.has(run.status)) continue;
    const current = newestRunByIssue.get(run.issueId);
    if (!current || run.createdAt > current.createdAt) newestRunByIssue.set(run.issueId, run);
  }
  const steps = new Map<string, LiveStep>();
  for (const [issueId, run] of newestRunByIssue) {
    const step = liveStepFromTranscript(transcriptByRun.get(run.id));
    if (step) steps.set(issueId, step);
  }
  return steps;
}
