// Browser test page for the Live tab. Renders the real component with API
// answers taken from tests/fixtures/. Built by e2e/build-harness.mjs.
import { createRoot } from "react-dom/client";
import { LivePanelView } from "../src/ui/components/LivePanel.js";
import { LiveTabView } from "../src/ui/components/LiveTab.js";
import { LiveApiError, type RunSummary } from "../src/ui/data/api.js";
import type { FetchLog } from "../src/ui/hooks/runLogLoader.js";

declare const FIXTURES: Record<string, string>;

const params = new URLSearchParams(location.search);
const scenario = params.get("scenario") ?? "history";
if (params.get("theme") === "dark") document.documentElement.classList.add("dark");

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const run = (runId: string, status: string, startedMin: number, durationMin: number | null, log: string): RunSummary => ({
  runId,
  status,
  agentId: runId === "r2" ? "a2" : "a1",
  adapterType: "claude_local",
  startedAt: minutesAgo(startedMin),
  finishedAt: durationMin === null ? null : minutesAgo(startedMin - durationMin),
  createdAt: minutesAgo(startedMin),
  logBytes: FIXTURES[log].length,
  error: null,
});

const scenarios: Record<string, { runs: Array<[RunSummary, string]>; fail?: number }> = {
  history: { runs: [[run("r2", "failed", 30, 4, "claude-bash-tests.ndjson"), "claude-bash-tests.ndjson"], [run("r1", "succeeded", 90, 3, "claude-edit-write.ndjson"), "claude-edit-write.ndjson"]] },
  running: { runs: [[run("r3", "running", 2, null, "claude-running.ndjson"), "claude-running.ndjson"], [run("r1", "succeeded", 90, 3, "claude-edit-write.ndjson"), "claude-edit-write.ndjson"]] },
  secrets: { runs: [[run("r4", "succeeded", 10, 1, "secrets.ndjson"), "secrets.ndjson"]] },
  other: { runs: [[run("r5", "succeeded", 10, 1, "other-adapter.ndjson"), "other-adapter.ndjson"]] },
  empty: { runs: [] },
  error: { runs: [], fail: 503 },
  forbidden: { runs: [], fail: 403 },
};

const current = scenarios[scenario] ?? scenarios.history;
const logs = new Map(current.runs.map(([summary, log]) => [summary.runId, FIXTURES[log]]));

const fetchRuns = async () => {
  if (current.fail) throw new LiveApiError(current.fail, `failed with ${current.fail}`);
  return current.runs.map(([summary]) => summary);
};

const fetchLogFor = (runId: string): FetchLog => async (offset) => {
  const content = logs.get(runId) ?? "";
  const end = Math.min(content.length, offset + 256000);
  return { content: content.slice(offset, end), nextOffset: end };
};

const loadAgentNames = async () => new Map([["a1", "Emil"], ["a2", "Paula"]]);

const View = params.get("view") === "panel" ? LivePanelView : LiveTabView;
createRoot(document.getElementById("root")!).render(
  <View issueId="issue-1" companyId="company-1" fetchRuns={fetchRuns} fetchLogFor={fetchLogFor} loadAgentNames={loadAgentNames} />,
);
