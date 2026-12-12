import { describe, expect, it } from "vitest";
import { createRunToolTracker } from "./run-tool-tracker.js";

const use = (id: string, name = "Bash") =>
  JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name, input: {} }] } }) + "\n";
const result = (id: string) =>
  JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: id, content: "ok" }] } }) + "\n";

describe("run tool tracker", () => {
  it("knows which tool is running from the stream-json output", () => {
    const t = createRunToolTracker();
    expect(t.openTool("r1")).toBeNull();
    t.observe("r1", "stdout", use("a", "Bash"));
    expect(t.openTool("r1")).toBe("Bash");
    t.observe("r1", "stdout", result("a"));
    expect(t.openTool("r1")).toBeNull();
  });

  it("joins lines split across chunks and ignores stderr and plain text", () => {
    const t = createRunToolTracker();
    const line = use("b", "Read");
    t.observe("r1", "stdout", "not json\n" + line.slice(0, 20));
    expect(t.openTool("r1")).toBeNull();
    t.observe("r1", "stderr", use("c"));
    t.observe("r1", "stdout", line.slice(20));
    expect(t.openTool("r1")).toBe("Read");
  });

  it("waits for the running tool to finish, up to the limit", async () => {
    const t = createRunToolTracker({ settleMs: 5 });
    t.observe("r1", "stdout", use("a", "Bash"));
    const waiting = t.waitForSafePoint("r1", 1000);
    setTimeout(() => t.observe("r1", "stdout", result("a")), 30);
    await expect(waiting).resolves.toEqual({ waitedForTool: "Bash", timedOut: false });
  });

  it("stops waiting at the limit and names the open tool", async () => {
    const t = createRunToolTracker({ settleMs: 5 });
    t.observe("r1", "stdout", use("a", "Bash"));
    await expect(t.waitForSafePoint("r1", 40)).resolves.toEqual({ waitedForTool: "Bash", timedOut: true });
  });

  it("does not wait when no tool runs", async () => {
    const t = createRunToolTracker();
    await expect(t.waitForSafePoint("r1", 1000)).resolves.toEqual({ waitedForTool: null, timedOut: false });
  });

  it("waits again when the next tool starts during the settle time", async () => {
    const t = createRunToolTracker({ settleMs: 30 });
    t.observe("r1", "stdout", use("a"));
    const waiting = t.waitForSafePoint("r1", 1000);
    setTimeout(() => { t.observe("r1", "stdout", result("a")); t.observe("r1", "stdout", use("b", "Edit")); }, 10);
    setTimeout(() => t.observe("r1", "stdout", result("b")), 80);
    const started = Date.now();
    await expect(waiting).resolves.toMatchObject({ timedOut: false });
    expect(Date.now() - started).toBeGreaterThanOrEqual(80);
  });

  it("forgets a run", () => {
    const t = createRunToolTracker();
    t.observe("r1", "stdout", use("a"));
    t.forget("r1");
    expect(t.openTool("r1")).toBeNull();
  });

  it("ignores output a run prints after it ended, so a later pause does not wait for it", () => {
    const t = createRunToolTracker();
    t.observe("r1", "stdout", use("a"), "agent-1");
    t.forget("r1");
    t.observe("r1", "stdout", use("b"), "agent-1");
    expect(t.openTool("r1")).toBeNull();
    expect(t.shouldDeferAgentStop("agent-1", 120_000)).toBe(false);
  });

  it("defers another stop while a tool runs, up to the grace", () => {
    const t = createRunToolTracker();
    expect(t.shouldDeferStop("r1", 1000, 0)).toBe(false);
    t.observe("r1", "stdout", use("a"));
    expect(t.shouldDeferStop("r1", 1000, 100)).toBe(true);
    expect(t.shouldDeferStop("r1", 1000, 900)).toBe(true);
    expect(t.shouldDeferStop("r1", 1000, 1100)).toBe(false);
    t.observe("r1", "stdout", result("a"));
    expect(t.shouldDeferStop("r1", 1000, 1200)).toBe(false);
  });

  it("defers an agent's stop while one of its runs is inside a tool", () => {
    const t = createRunToolTracker();
    t.observe("r1", "stdout", use("a"), "agent-1");
    t.observe("r2", "stdout", use("b"), "agent-2");
    t.observe("r2", "stdout", result("b"), "agent-2");
    expect(t.shouldDeferAgentStop("agent-1", 1000, 0)).toBe(true);
    expect(t.shouldDeferAgentStop("agent-2", 1000, 0)).toBe(false);
    expect(t.shouldDeferAgentStop("agent-1", 1000, 1500)).toBe(false);
  });
});
