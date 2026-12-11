import { describe, expect, it } from "vitest";
import { createNdjsonBuffer } from "../../src/ui/data/ndjson.js";
import { createRunParser } from "../../src/ui/model/parse.js";
import { createRunLogLoader, OLDER_ENTRIES_NOTICE, TAIL_BYTES } from "../../src/ui/hooks/runLogLoader.js";

function syntheticLog(events: number): string {
  const lines: string[] = [];
  for (let i = 0; i < events; i += 1) {
    const id = `toolu_${i}`;
    const chunk =
      i % 2 === 0
        ? JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id, name: "Bash", input: { command: `echo step ${i} ${"x".repeat(160)}` } }] } })
        : JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: `toolu_${i - 1}`, content: `step ${i - 1} ${"y".repeat(200)}`, is_error: false }] }, tool_use_result: { stdout: `step ${i - 1} ${"y".repeat(200)}`, stderr: "" } });
    lines.push(JSON.stringify({ ts: "2026-12-10T10:00:00.000Z", attemptId: "a", stream: "stdout", chunk: `${chunk}\n`, seq: i }));
  }
  return `${lines.join("\n")}\n`;
}

describe("large run logs", () => {
  const log = syntheticLog(40000);

  it("is a 20 MB log", () => {
    expect(log.length).toBeGreaterThan(19_000_000);
  });

  it("opens with only the last 2 MB, aligned to a record, and says so", async () => {
    const calls: Array<{ offset: number; align?: boolean }> = [];
    const loader = createRunLogLoader("r1", {
      active: () => false,
      logBytes: log.length,
      fetchLog: async (offset, options) => {
        calls.push({ offset, align: options.alignStartToRecord });
        let start = offset;
        if (options.alignStartToRecord) start = log.lastIndexOf("\n", offset) + 1;
        const end = Math.min(log.length, offset + 256000);
        return { content: log.slice(start, end), nextOffset: end };
      },
    });
    const controller = new AbortController();
    let step = await loader.step(controller.signal);
    while (step === "again") step = await loader.step(controller.signal);
    expect(calls[0]).toEqual({ offset: log.length - TAIL_BYTES, align: true });
    expect(calls.slice(1).every((call) => call.align === undefined)).toBe(true);
    expect(calls.at(-1)!.offset + 256000).toBeGreaterThanOrEqual(log.length);
    const events = loader.events();
    expect(events[0]).toMatchObject({ kind: "notice", text: OLDER_ENTRIES_NOTICE });
    expect(events.length).toBeGreaterThan(1500);
    expect(events.length).toBeLessThan(20000);
    expect(loader.truncated()).toBe(true);
  });

  it("parses 2 MB in under 300 ms", () => {
    const tail = log.slice(log.indexOf("\n", log.length - TAIL_BYTES) + 1);
    const parser = createRunParser();
    const buffer = createNdjsonBuffer();
    const started = performance.now();
    parser.push(buffer.push(tail));
    const elapsed = performance.now() - started;
    expect(parser.events().length).toBeGreaterThan(1500);
    expect(elapsed).toBeLessThan(300);
  });
});
