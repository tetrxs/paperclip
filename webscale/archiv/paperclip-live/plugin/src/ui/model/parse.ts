import type { LogRecord } from "../data/ndjson.js";
import type { CommandEvent, DiffHunk, FileEvent, LiveEvent, NoticeEvent, TextEvent } from "./events.js";
import { isSensitivePath, MASK, maskCommandOutput, maskSecrets } from "./mask.js";
import { detectTestSummary } from "./tests.js";

export const UNSUPPORTED_FORMAT_NOTICE = "Dieser Lauf nutzt ein Protokollformat, das Live noch nicht anzeigt.";

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => !!value && typeof value === "object" && !Array.isArray(value);
const asString = (value: unknown): string => (typeof value === "string" ? value : "");

const FILE_TOOLS = new Set(["Edit", "Write", "MultiEdit"]);

interface Pending {
  kind: "command" | "file";
  event: CommandEvent | FileEvent;
  input: Json;
}

function toHunks(patch: unknown): DiffHunk[] {
  if (!Array.isArray(patch)) return [];
  return patch.filter(isObject).map((hunk) => ({
    oldStart: typeof hunk.oldStart === "number" ? hunk.oldStart : 0,
    newStart: typeof hunk.newStart === "number" ? hunk.newStart : 0,
    lines: Array.isArray(hunk.lines) ? hunk.lines.map(String) : [],
  }));
}

function addedHunk(content: string): DiffHunk[] {
  const lines = content.replace(/\n$/, "").split("\n");
  return content ? [{ oldStart: 0, newStart: 1, lines: lines.map((line) => `+${line}`) }] : [];
}

function replaceHunk(oldText: string, newText: string): DiffHunk[] {
  const lines = [
    ...(oldText ? oldText.split("\n").map((line) => `-${line}`) : []),
    ...(newText ? newText.split("\n").map((line) => `+${line}`) : []),
  ];
  return lines.length ? [{ oldStart: 1, newStart: 1, lines }] : [];
}

const PEM_BEGIN = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/;
const PEM_END = /-----END [A-Z0-9 ]*PRIVATE KEY-----/;

/** Masks diff lines. Key blocks span several lines, so they are tracked across lines. */
function maskHunks(hunks: DiffHunk[]): DiffHunk[] {
  return hunks.map((hunk) => {
    let inKey = false;
    const lines = hunk.lines.map((line) => {
      const sign = line.slice(0, 1);
      const body = line.slice(1);
      if (inKey) {
        if (PEM_END.test(body)) {
          inKey = false;
          return sign + body.replace(/^.*?(-----END [A-Z0-9 ]*PRIVATE KEY-----)/, `${MASK}$1`);
        }
        return sign + MASK;
      }
      if (PEM_BEGIN.test(body) && !PEM_END.test(body)) {
        inKey = true;
        return sign + body.replace(/(-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----).*$/, "$1");
      }
      return sign + maskSecrets(body);
    });
    return { ...hunk, lines };
  });
}

function stats(hunks: DiffHunk[]) {
  let linesAdded = 0;
  let linesRemoved = 0;
  let charsAdded = 0;
  let charsRemoved = 0;
  for (const hunk of hunks) {
    for (const line of hunk.lines) {
      if (line.startsWith("+")) {
        linesAdded += 1;
        charsAdded += line.length - 1;
      } else if (line.startsWith("-")) {
        linesRemoved += 1;
        charsRemoved += line.length - 1;
      }
    }
  }
  return { linesAdded, linesRemoved, charsAdded, charsRemoved };
}

function resultText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (isObject(part) && typeof part.text === "string" ? part.text : ""))
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

/**
 * Turns the records of one run log into Live cards. Feed records in order with
 * push(); events() returns all cards so far. Claude Code stream-json lines can
 * be split across records or share one, so text is buffered per stream.
 */
export function createRunParser(): { push(records: LogRecord[]): LiveEvent[]; events(): LiveEvent[] } {
  const events: LiveEvent[] = [];
  const pending = new Map<string, Pending>();
  const ignoredTools = new Set<string>();
  const buffers = new Map<string, string>();
  let cwd = "";
  let sawRecords = false;
  let sawClaude = false;
  let counter = 0;

  const nextId = (prefix: string) => `${prefix}-${++counter}`;

  const relative = (path: string) => {
    let out = path;
    if (cwd && out.startsWith(`${cwd}/`)) out = out.slice(cwd.length + 1);
    return maskSecrets(out);
  };

  const fileEvent = (
    id: string,
    ts: string,
    tool: FileEvent["tool"],
    rawPath: string,
    action: FileEvent["action"],
    rawHunks: DiffHunk[],
    status: FileEvent["status"],
    commandId?: string,
  ): FileEvent => {
    const hidden = isSensitivePath(rawPath);
    const hunks = hidden ? [] : maskHunks(rawHunks);
    return {
      kind: "file", id, ts, tool, action, path: relative(rawPath), hidden, hunks, status,
      ...(hidden ? { linesAdded: 0, linesRemoved: 0, charsAdded: 0, charsRemoved: 0 } : stats(hunks)),
      ...(commandId ? { commandId } : {}),
    };
  };

  const insertAfter = (anchorId: string, newEvents: LiveEvent[]) => {
    let index = events.findIndex((event) => event.id === anchorId);
    if (index < 0) {
      events.push(...newEvents);
      return;
    }
    while (index + 1 < events.length && (events[index + 1] as FileEvent).commandId === anchorId) index += 1;
    events.splice(index + 1, 0, ...newEvents);
  };

  const onToolUse = (block: Json, ts: string) => {
    const id = asString(block.id) || nextId("tool");
    const name = asString(block.name);
    const input = isObject(block.input) ? block.input : {};
    if (name === "Bash") {
      const command = maskSecrets(asString(input.command));
      const description = asString(input.description) ? maskSecrets(asString(input.description)) : null;
      const event: CommandEvent = {
        kind: "command", id, ts, command, description, output: "", exitCode: null, status: "running",
        tests: null, durationMs: null, note: null,
      };
      events.push(event);
      pending.set(id, { kind: "command", event, input });
    } else if (FILE_TOOLS.has(name)) {
      const path = asString(input.file_path);
      const fallback =
        name === "Write"
          ? addedHunk(asString(input.content))
          : name === "Edit"
            ? replaceHunk(asString(input.old_string), asString(input.new_string))
            : [];
      const event = fileEvent(id, ts, name as FileEvent["tool"], path, name === "Write" ? "create" : "edit", fallback, "running");
      events.push(event);
      pending.set(id, { kind: "file", event, input });
    } else {
      ignoredTools.add(id);
    }
  };

  const onToolResult = (block: Json, result: Json | null, ts: string) => {
    const id = asString(block.tool_use_id);
    const entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    const isError = block.is_error === true;
    const text = resultText(block.content);

    if (entry.kind === "command") {
      const event = entry.event as CommandEvent;
      const exitMatch = /^Exit code (\d+)/.exec(text);
      const interpretation = result && typeof result.returnCodeInterpretation === "string" ? result.returnCodeInterpretation : null;
      const stdout = result ? asString(result.stdout) : "";
      const stderr = result ? asString(result.stderr) : "";
      const raw = stdout || stderr ? [stdout, stderr].filter(Boolean).join("\n") : text.replace(/^Exit code \d+\n?/, "");
      event.output = maskCommandOutput(asString(entry.input.command), raw);
      event.exitCode = isError ? (exitMatch ? Number(exitMatch[1]) : null) : interpretation ? 1 : 0;
      event.note = interpretation ? maskSecrets(interpretation) : null;
      event.tests = detectTestSummary(event.command, event.output);
      const testsFailed = result?.hiddenRunFailure === "tests" || (event.tests?.failed ?? 0) > 0;
      event.status = isError || result?.interrupted === true || testsFailed ? "error" : "done";
      const started = Date.parse(event.ts);
      const finished = Date.parse(ts);
      event.durationMs = Number.isFinite(started) && Number.isFinite(finished) ? Math.max(0, finished - started) : null;

      const diff = result && isObject(result.bashEditDiff) ? result.bashEditDiff : null;
      if (diff && Array.isArray(diff.files)) {
        const cards = diff.files.filter(isObject).map((file, index) =>
          fileEvent(
            `${id}:file:${index}`,
            ts,
            "Bash",
            asString(file.filePath),
            file.deleted === true ? "delete" : file.created === true ? "create" : "edit",
            toHunks(file.hunks),
            "done",
            id,
          ),
        );
        insertAfter(id, cards);
      }
      return;
    }

    const event = entry.event as FileEvent;
    const index = events.indexOf(event);
    const patch = result ? toHunks(result.structuredPatch) : [];
    let hunks = patch;
    let action = event.action;
    if (result && result.type === "create") action = "create";
    else if (result && typeof result.originalFile === "string" && event.tool === "Write") action = "edit";
    if (!hunks.length && result && typeof result.content === "string" && action === "create") hunks = addedHunk(result.content);
    if (!hunks.length) hunks = event.hidden ? [] : event.hunks;
    const rawPath = result && typeof result.filePath === "string" ? result.filePath : asString(entry.input.file_path);
    const updated = fileEvent(event.id, event.ts, event.tool, rawPath, action, hunks, isError ? "error" : "done");
    if (index >= 0) events[index] = updated;
  };

  const onLine = (line: string, ts: string) => {
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return;
    }
    if (!isObject(value) || typeof value.type !== "string") return;
    const type = value.type;
    if (type === "system" && value.subtype === "init") {
      sawClaude = true;
      cwd = asString(value.cwd).replace(/\/$/, "");
      return;
    }
    if (type === "assistant" && isObject(value.message) && Array.isArray(value.message.content)) {
      sawClaude = true;
      for (const block of value.message.content) {
        if (!isObject(block)) continue;
        if (block.type === "text" && asString(block.text).trim()) {
          const event: TextEvent = { kind: "text", id: nextId("text"), ts, text: maskSecrets(asString(block.text).trim()) };
          events.push(event);
        } else if (block.type === "tool_use") {
          onToolUse(block, ts);
        }
      }
      return;
    }
    if (type === "user" && isObject(value.message) && Array.isArray(value.message.content)) {
      sawClaude = true;
      const result = isObject(value.tool_use_result) ? value.tool_use_result : null;
      for (const block of value.message.content) {
        if (isObject(block) && block.type === "tool_result") onToolResult(block, result, ts);
      }
      return;
    }
    if (type === "result" || type === "rate_limit_event") sawClaude = true;
  };

  return {
    push(records) {
      const before = events.length;
      for (const record of records) {
        sawRecords = true;
        if (record.stream !== "stdout") continue;
        const text = (buffers.get(record.stream) ?? "") + record.chunk;
        const lines = text.split("\n");
        buffers.set(record.stream, lines.pop() ?? "");
        for (const line of lines) if (line.trim()) onLine(line, record.ts);
      }
      return events.slice(before);
    },
    events() {
      if (sawRecords && !sawClaude) {
        const notice: NoticeEvent = { kind: "notice", id: "notice-format", ts: "", text: UNSUPPORTED_FORMAT_NOTICE };
        return [notice];
      }
      return [...events];
    },
  };
}
