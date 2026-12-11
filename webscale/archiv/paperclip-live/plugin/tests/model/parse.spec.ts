import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createNdjsonBuffer, type LogRecord } from "../../src/ui/data/ndjson.js";
import type { CommandEvent, FileEvent, LiveEvent } from "../../src/ui/model/events.js";
import { createRunParser, UNSUPPORTED_FORMAT_NOTICE } from "../../src/ui/model/parse.js";

function records(name: string): LogRecord[] {
  return createNdjsonBuffer().push(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), "utf8"));
}

function parse(name: string): LiveEvent[] {
  const parser = createRunParser();
  parser.push(records(name));
  return parser.events();
}

const files = (events: LiveEvent[]) => events.filter((event): event is FileEvent => event.kind === "file");
const commands = (events: LiveEvent[]) => events.filter((event): event is CommandEvent => event.kind === "command");

describe("createRunParser with edits", () => {
  const events = parse("claude-edit-write.ndjson");

  it("emits text, file and command cards in order, without thinking or reads", () => {
    expect(events.map((event) => (event.kind === "file" ? `file:${event.path}` : event.kind))).toEqual([
      "text",
      "file:src/greeting.ts",
      "file:tests/greeting.spec.ts",
      "command",
      "file:config/app.yaml",
      "file:docs/notes.md",
      "text",
    ]);
    expect(JSON.stringify(events)).not.toContain("internal reasoning");
  });

  it("takes Edit hunks from structuredPatch and counts lines and characters", () => {
    const edit = files(events)[0];
    expect(edit).toMatchObject({ tool: "Edit", action: "edit", status: "done", hidden: false, linesAdded: 1, linesRemoved: 1 });
    expect(edit.hunks).toEqual([
      {
        oldStart: 1,
        newStart: 1,
        lines: [" export function greet(name: string): string {", '-  return "Hallo";', "+  return `Hallo ${name}`;", " }"],
      },
    ]);
    expect(edit.charsAdded).toBe("  return `Hallo ${name}`;".length);
    expect(edit.charsRemoved).toBe('  return "Hallo";'.length);
  });

  it("builds an all-added hunk for a new file from Write", () => {
    const write = files(events)[1];
    expect(write).toMatchObject({ tool: "Write", action: "create", linesAdded: 5, linesRemoved: 0 });
    expect(write.hunks[0].lines[0]).toBe('+import { greet } from "../src/greeting";');
    expect(write.hunks[0].lines).toHaveLength(5);
  });

  it("turns bashEditDiff into file cards right after their command", () => {
    const [config, notes] = files(events).slice(2);
    const command = commands(events)[0];
    expect(config).toMatchObject({ tool: "Bash", action: "edit", commandId: command.id, linesAdded: 1, linesRemoved: 1 });
    expect(notes).toMatchObject({ tool: "Bash", action: "create", path: "docs/notes.md", linesAdded: 1 });
    expect(command).toMatchObject({ status: "done", exitCode: 0, tests: null });
    expect(command.command).toContain("sed -i");
  });

  it("gives every event a stable id and timestamp", () => {
    expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
    expect(events.every((event) => event.ts.startsWith("2026-12-10T13:"))).toBe(true);
  });
});

describe("createRunParser with commands", () => {
  const cmds = commands(parse("claude-bash-tests.ndjson"));

  it("reads output, exit status and tests", () => {
    expect(cmds.map((command) => [command.command, command.exitCode, command.status])).toEqual([
      ["pnpm vitest run", 0, "done"],
      ["npx playwright test e2e/live.spec.ts", 1, "error"],
      ["grep -rn TODO src", 1, "done"],
      ["pnpm lint", 2, "error"],
    ]);
    expect(cmds[0].tests).toEqual({ tool: "vitest", passed: 24, failed: 0, skipped: 1 });
    expect(cmds[1].tests).toEqual({ tool: "playwright", passed: 3, failed: 1, skipped: 0 });
    expect(cmds[0].output).toContain("24 passed");
    expect(cmds[1].output.startsWith("Exit code")).toBe(false);
    expect(cmds[2].note).toBe("No matches found");
    expect(cmds[3].output).toContain("Unexpected var");
    expect(cmds[0].durationMs).toBe(1500);
  });
});

describe("createRunParser with a running run", () => {
  it("shows the last command as running", () => {
    const cmds = commands(parse("claude-running.ndjson"));
    expect(cmds.map((command) => command.status)).toEqual(["done", "running"]);
    expect(cmds[1]).toMatchObject({ exitCode: null, output: "", durationMs: null });
  });
});

describe("createRunParser robustness", () => {
  it("joins stream-json lines that are split across records", () => {
    const whole = records("claude-bash-tests.ndjson");
    const split: LogRecord[] = [];
    for (const record of whole) {
      const middle = Math.floor(record.chunk.length / 2);
      split.push({ ...record, chunk: record.chunk.slice(0, middle) }, { ...record, chunk: record.chunk.slice(middle) });
    }
    const merged: LogRecord = { ...whole[0], chunk: whole.slice(1, 3).map((record) => record.chunk).join("") };
    const a = createRunParser();
    a.push(split);
    const b = createRunParser();
    b.push([whole[0], merged, ...whole.slice(3)]);
    const expected = parse("claude-bash-tests.ndjson").map((event) => event.kind);
    expect(a.events().map((event) => event.kind)).toEqual(expected);
    expect(b.events().map((event) => event.kind)).toEqual(expected);
  });

  it("keeps state across pushes", () => {
    const all = records("claude-edit-write.ndjson");
    const parser = createRunParser();
    for (const record of all) parser.push([record]);
    expect(parser.events().map((event) => event.kind)).toEqual(parse("claude-edit-write.ndjson").map((event) => event.kind));
  });

  it("returns one notice for logs of other adapters and survives non-JSON chunks", () => {
    const events = parse("other-adapter.ndjson");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: "notice", text: UNSUPPORTED_FORMAT_NOTICE });
  });

  it("returns no events for an empty log", () => {
    expect(createRunParser().events()).toEqual([]);
  });

  it("hides the content of sensitive files", () => {
    const hidden = files(parse("secrets.ndjson")).filter((file) => file.hidden);
    expect(hidden.map((file) => file.path)).toEqual([".env", ".npmrc"]);
    expect(hidden.every((file) => file.hunks.length === 0)).toBe(true);
  });
});
