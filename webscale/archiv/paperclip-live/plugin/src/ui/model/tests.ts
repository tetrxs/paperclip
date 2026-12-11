import type { TestSummary } from "./events.js";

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
  return {
    tool: "pytest",
    passed: count(line[1], "passed"),
    failed: count(line[1], "failed") + count(line[1], "errors?"),
    skipped: count(line[1], "skipped"),
  };
}

function playwright(command: string, output: string): TestSummary | null {
  const passed = /^\s+(\d+) passed\b/m.exec(output);
  const failed = /^\s+(\d+) failed\s*$/m.exec(output);
  if (!passed && !failed) return null;
  if (!/playwright/i.test(command) && !/^Running \d+ tests? using/m.test(output)) return null;
  const skipped = /^\s+(\d+) skipped\s*$/m.exec(output);
  return {
    tool: "playwright",
    passed: passed ? Number(passed[1]) : 0,
    failed: failed ? Number(failed[1]) : 0,
    skipped: skipped ? Number(skipped[1]) : 0,
  };
}

function goTest(command: string, output: string): TestSummary | null {
  if (!/\bgo\s+test\b/.test(command)) return null;
  const passed = (output.match(/^ok\s+\S+/gm) ?? []).length;
  const failed = (output.match(/^FAIL\s+\S+/gm) ?? []).length;
  const skipped = (output.match(/^\?\s+\S+\s+\[no test files\]/gm) ?? []).length;
  if (passed + failed === 0) return null;
  return { tool: "go", passed, failed, skipped };
}

/** Finds the test result summary in a command's output, if there is one. */
export function detectTestSummary(command: string, output: string): TestSummary | null {
  return vitest(output) ?? jest(output) ?? pytest(output) ?? playwright(command, output) ?? goTest(command, output);
}
