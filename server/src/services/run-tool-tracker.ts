// Knows which tool a running agent is in the middle of (G1, safe point).
//
// Local CLIs that print stream-json (Claude Code and compatible) announce a
// tool with a `tool_use` block and close it with a `tool_result`. Between the
// two a test or build is running, so freezing there would throw that work
// away. Freezing waits until no tool is open, at most a limit, then stops the
// run anyway and remembers which tool was still open. Adapters with other
// output formats have no open tools here and freeze right away, as before.
// The state lives in memory only: after a restart no run is running anyway.

export type SafePointResult = { waitedForTool: string | null; timedOut: boolean };

type RunState = { agentId: string | null; buffer: string; open: Map<string, string>; lastTool: string | null; touchedAt: number; stopAskedAt: number | null };

const MAX_BUFFER = 1_000_000;
const STALE_MS = 12 * 60 * 60 * 1000;

export function createRunToolTracker(options: { settleMs?: number; pollMs?: number } = {}) {
  const settleMs = options.settleMs ?? 250;
  const pollMs = options.pollMs ?? 100;
  const runs = new Map<string, RunState>();
  // Runs that ended: a stopped process can still print for a moment, and that
  // must not open a tool again. Bounded, oldest dropped first.
  const ended = new Set<string>();

  function state(runId: string) {
    let s = runs.get(runId);
    if (!s) {
      s = { agentId: null, buffer: "", open: new Map(), lastTool: null, touchedAt: Date.now(), stopAskedAt: null };
      runs.set(runId, s);
    }
    return s;
  }

  function readLine(s: RunState, line: string) {
    if (!line.includes("tool_")) return;
    let event: unknown;
    try { event = JSON.parse(line); } catch { return; }
    const content = (event as { message?: { content?: unknown } })?.message?.content;
    if (!Array.isArray(content)) return;
    for (const block of content as Array<Record<string, unknown>>) {
      if (block?.type === "tool_use" && typeof block.id === "string") {
        const name = typeof block.name === "string" ? block.name : "tool";
        s.open.set(block.id, name);
        s.lastTool = name;
      } else if (block?.type === "tool_result" && typeof block.tool_use_id === "string") {
        s.open.delete(block.tool_use_id);
      }
    }
  }

  function sweep(now: number) {
    for (const [id, s] of runs) if (now - s.touchedAt > STALE_MS) runs.delete(id);
  }

  function observe(runId: string, stream: "stdout" | "stderr", chunk: string, agentId?: string) {
    if (stream !== "stdout" || !chunk || ended.has(runId)) return;
    const now = Date.now();
    if (runs.size > 200) sweep(now);
    const s = state(runId);
    if (agentId) s.agentId = agentId;
    s.touchedAt = now;
    s.buffer += chunk;
    if (s.buffer.length > MAX_BUFFER) s.buffer = s.buffer.slice(s.buffer.lastIndexOf("\n") + 1);
    let newline = s.buffer.indexOf("\n");
    while (newline >= 0) {
      readLine(s, s.buffer.slice(0, newline).trim());
      s.buffer = s.buffer.slice(newline + 1);
      newline = s.buffer.indexOf("\n");
    }
  }

  function openTool(runId: string): string | null {
    const s = runs.get(runId);
    if (!s || s.open.size === 0) return null;
    return [...s.open.values()].at(-1) ?? null;
  }

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Resolves when no tool is open for `settleMs`, or when `limitMs` has passed. */
  async function waitForSafePoint(runId: string, limitMs: number): Promise<SafePointResult> {
    const first = openTool(runId);
    if (!first) return { waitedForTool: null, timedOut: false };
    const deadline = Date.now() + limitMs;
    let waitedFor: string = first;
    while (Date.now() < deadline) {
      const open = openTool(runId);
      if (open) {
        waitedFor = open;
        await sleep(Math.min(pollMs, Math.max(1, deadline - Date.now())));
        continue;
      }
      // A finished tool is often followed by the next one at once; freeze only
      // when the agent stays between tools for a moment.
      await sleep(settleMs);
      if (!openTool(runId)) return { waitedForTool: waitedFor, timedOut: false };
    }
    return { waitedForTool: openTool(runId) ?? waitedFor, timedOut: Boolean(openTool(runId)) };
  }

  /**
   * For stops that do not wait themselves (the lifecycle worker of a pause):
   * true while the run is inside a tool and the grace since the first ask has
   * not run out, so the stop is tried again a little later.
   */
  function shouldDeferStop(runId: string, limitMs: number, now = Date.now()): boolean {
    const s = runs.get(runId);
    if (!s || s.open.size === 0) return false;
    s.stopAskedAt ??= now;
    return now - s.stopAskedAt < limitMs;
  }

  /** shouldDeferStop for any run of the agent this process is executing. */
  function shouldDeferAgentStop(agentId: string, limitMs: number, now = Date.now()): boolean {
    let defer = false;
    for (const [runId, s] of runs) if (s.agentId === agentId && shouldDeferStop(runId, limitMs, now)) defer = true;
    return defer;
  }

  function forget(runId: string) {
    runs.delete(runId);
    ended.add(runId);
    if (ended.size > 1000) ended.delete(ended.values().next().value!);
  }

  return { observe, openTool, waitForSafePoint, shouldDeferStop, shouldDeferAgentStop, forget };
}

export type RunToolTracker = ReturnType<typeof createRunToolTracker>;

/** One tracker for the server process, fed by every run's output. */
export const runToolTracker = createRunToolTracker();
