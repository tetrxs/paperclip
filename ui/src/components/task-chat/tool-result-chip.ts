import type { TaskChatToolItem } from "./task-chat-model";
import { mcpToolIdentity, toolTaxonomy } from "./tool-taxonomy";

export interface TestSummary {
  tool: "vitest" | "jest" | "pytest" | "playwright" | "go";
  passed: number;
  failed: number;
  skipped: number;
}

/** A short verdict for a finished tool call: what a reader would otherwise dig out of the output. */
export interface ToolResultChip {
  kind: "tests" | "http" | "connector";
  tone: "success" | "failure";
  text: string;
}

const count = (text: string, word: string): number => {
  const match = new RegExp(String.raw`(\d+)\s+${word}`, "i").exec(text);
  return match ? Number(match[1]) : 0;
};

function vitest(output: string): TestSummary | null {
  const line = /^\s*Tests\s+((?:\d+\s+\w+\s*\|?\s*)+)\(\d+\)\s*$/m.exec(output);
  if (!line) return null;
  return { tool: "vitest", passed: count(line[1], "passed"), failed: count(line[1], "failed"), skipped: count(line[1], "skipped") + count(line[1], "todo") };
}

function jest(output: string): TestSummary | null {
  const line = /^Tests:\s+(.*\d+\s+total)\s*$/m.exec(output);
  if (!line) return null;
  return { tool: "jest", passed: count(line[1], "passed"), failed: count(line[1], "failed"), skipped: count(line[1], "skipped") + count(line[1], "todo") };
}

function pytest(output: string): TestSummary | null {
  const line = /^=*\s*((?:\d+\s+(?:passed|failed|skipped|error|errors|xfailed|xpassed|deselected),?\s*)+)in\s+[\d.]+s\b.*$/m.exec(output);
  if (!line) return null;
  return { tool: "pytest", passed: count(line[1], "passed"), failed: count(line[1], "failed") + count(line[1], "errors?"), skipped: count(line[1], "skipped") };
}

function playwright(command: string, output: string): TestSummary | null {
  const passed = /^\s+(\d+) passed\b/m.exec(output);
  const failed = /^\s+(\d+) failed\s*$/m.exec(output);
  if (!passed && !failed) return null;
  if (!/playwright/i.test(command) && !/^Running \d+ tests? using/m.test(output)) return null;
  const skipped = /^\s+(\d+) skipped\s*$/m.exec(output);
  return { tool: "playwright", passed: passed ? Number(passed[1]) : 0, failed: failed ? Number(failed[1]) : 0, skipped: skipped ? Number(skipped[1]) : 0 };
}

function goTest(command: string, output: string): TestSummary | null {
  if (!/\bgo\s+test\b/.test(command)) return null;
  const passed = (output.match(/^ok\s+\S+/gm) ?? []).length;
  const failed = (output.match(/^FAIL\s+\S+/gm) ?? []).length;
  const skipped = (output.match(/^\?\s+\S+\s+\[no test files\]/gm) ?? []).length;
  if (passed + failed === 0) return null;
  return { tool: "go", passed, failed, skipped };
}

/** The test result summary in a command's output, if there is one. */
export function detectTestSummary(command: string, output: string): TestSummary | null {
  return vitest(output) ?? jest(output) ?? pytest(output) ?? playwright(command, output) ?? goTest(command, output);
}

const HTTP_CLIENT = /\b(curl|wget|http|https|xh)\b/;

/** Last status line of an HTTP client's output (redirects print several). */
function httpStatus(command: string, output: string): number | null {
  if (!HTTP_CLIENT.test(command)) return null;
  const codes = [...output.matchAll(/^HTTP(?:\/\d(?:\.\d)?)?\s+(\d{3})\b/gm)].map((match) => Number(match[1]));
  return codes.length ? codes[codes.length - 1]! : null;
}

function connectorName(namespace: string): string {
  return namespace
    .replace(/^claude[_-]ai[_-]/i, "")
    .split(/[_\-\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/**
 * Chip for a finished call whose result has a clear meaning: a test run, an
 * HTTP status, or a connector action. Anything else gets no chip rather than
 * a guessed one; command exit codes are shown by the command card itself.
 */
export function toolResultChip(
  item: Pick<TaskChatToolItem, "rawName" | "name" | "target" | "detail" | "status">,
): ToolResultChip | null {
  if (item.status !== "completed" && item.status !== "failed") return null;
  const raw = item.rawName ?? item.name;
  const connector = mcpToolIdentity(raw);
  if (connector) {
    const failed = item.status === "failed";
    return { kind: "connector", tone: failed ? "failure" : "success", text: `${connectorName(connector.namespace)} · ${failed ? "failed" : "done"}` };
  }
  if (toolTaxonomy(raw).family !== "terminal") return null;
  const command = item.target ?? "";
  const output = item.detail ?? "";
  const tests = detectTestSummary(command, output);
  if (tests) {
    const parts = [`${tests.passed} passed`];
    if (tests.failed > 0) parts.push(`${tests.failed} failed`);
    return { kind: "tests", tone: tests.failed > 0 ? "failure" : "success", text: parts.join(", ") };
  }
  const status = httpStatus(command, output);
  if (status != null) return { kind: "http", tone: status >= 400 ? "failure" : "success", text: `HTTP ${status}` };
  return null;
}

const READ_VERBS = new Set([
  "get", "list", "search", "read", "fetch", "find", "query", "view", "lookup", "describe",
  "retrieve", "show", "check", "count", "browse", "download", "export", "status",
]);

/**
 * Whether a connector call only reads (get, list, search…) rather than changes
 * something. Unknown verbs count as changes, so they stay visible.
 */
export function isReadOnlyConnectorCall(rawName: string | undefined | null): boolean {
  const identity = mcpToolIdentity(rawName ?? "");
  if (!identity) return false;
  const words = identity.name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const service = identity.namespace.toLowerCase();
  const verbs = words.filter((word) => !service.includes(word));
  return READ_VERBS.has(verbs[0] ?? "");
}

/** The connector's display name, e.g. "Google Calendar" for mcp__claude_ai_Google_Calendar__…. */
export function connectorDisplayName(rawName: string | undefined | null): string | null {
  const identity = mcpToolIdentity(rawName ?? "");
  return identity ? connectorName(identity.namespace) : null;
}
