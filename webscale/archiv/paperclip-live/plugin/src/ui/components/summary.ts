import type { LiveEvent } from "../model/events.js";

export interface RunStats {
  files: number;
  linesAdded: number;
  linesRemoved: number;
  testsPassed: number;
  testsFailed: number;
  hasTests: boolean;
}

/** Totals for the run header. */
export function summarize(events: LiveEvent[]): RunStats {
  const paths = new Set<string>();
  const stats: RunStats = { files: 0, linesAdded: 0, linesRemoved: 0, testsPassed: 0, testsFailed: 0, hasTests: false };
  for (const event of events) {
    if (event.kind === "file") {
      paths.add(event.path);
      stats.linesAdded += event.linesAdded;
      stats.linesRemoved += event.linesRemoved;
    } else if (event.kind === "command" && event.tests) {
      stats.hasTests = true;
      stats.testsPassed += event.tests.passed;
      stats.testsFailed += event.tests.failed;
    }
  }
  stats.files = paths.size;
  return stats;
}

export type RunState = "queued" | "running" | "done" | "failed" | "cancelled";

export function runState(status: string): RunState {
  if (status === "queued") return "queued";
  if (status === "running") return "running";
  if (status === "succeeded") return "done";
  if (status === "cancelled") return "cancelled";
  return status === "failed" || status === "timed_out" || status === "error" ? "failed" : "done";
}
