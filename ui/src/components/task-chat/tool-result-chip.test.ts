import { describe, expect, it } from "vitest";
import { detectTestSummary, toolResultChip } from "./tool-result-chip";

const VITEST = ` RUN  v3.2.4 /repo/ui

 ✓ src/lib/outcome-label.test.ts (5 tests) 4ms
 ❯ src/lib/cost-label.test.ts (4 tests | 1 failed) 9ms

 Test Files  1 failed | 626 passed (627)
      Tests  1 failed | 7557 passed | 1 skipped (7559)
   Start at  15:02:11
   Duration  266.01s`;

const JEST = `PASS src/a.test.js
FAIL src/b.test.js
Test Suites: 1 failed, 1 passed, 2 total
Tests:       2 failed, 40 passed, 42 total
Snapshots:   0 total
Time:        3.2 s`;

const PYTEST = `============================= test session starts ==============================
collected 215 items

tests/test_api.py ........................F.F.                           [100%]
=================== 2 failed, 212 passed, 1 skipped in 4.31s ===================`;

const PLAYWRIGHT = `Running 12 tests using 4 workers

  12 passed (18.4s)`;

const GO = `ok  	example.com/app/auth	0.012s
FAIL	example.com/app/billing	0.020s
?   	example.com/app/cmd	[no test files]`;

describe("detectTestSummary", () => {
  it("reads vitest, jest, pytest, playwright and go output", () => {
    expect(detectTestSummary("pnpm test", VITEST)).toEqual({ tool: "vitest", passed: 7557, failed: 1, skipped: 1 });
    expect(detectTestSummary("npx jest", JEST)).toEqual({ tool: "jest", passed: 40, failed: 2, skipped: 0 });
    expect(detectTestSummary("pytest", PYTEST)).toEqual({ tool: "pytest", passed: 212, failed: 2, skipped: 1 });
    expect(detectTestSummary("npx playwright test", PLAYWRIGHT)).toEqual({ tool: "playwright", passed: 12, failed: 0, skipped: 0 });
    expect(detectTestSummary("go test ./...", GO)).toEqual({ tool: "go", passed: 1, failed: 1, skipped: 1 });
  });

  it("finds nothing in output that is not a test run", () => {
    expect(detectTestSummary("pnpm build", "built in 3.1s")).toBeNull();
    expect(detectTestSummary("ls", "12 passed.txt\nnotes.md")).toBeNull();
  });
});

describe("toolResultChip", () => {
  const bash = (command: string, detail: string, status: "completed" | "failed" = "completed") =>
    ({ rawName: "Bash", name: "Bash", target: command, detail, status });

  it("summarizes a passing and a failing test run", () => {
    expect(toolResultChip(bash("pnpm test", "Test Files  3 passed (3)\n     Tests  12 passed (12)")))
      .toEqual({ kind: "tests", tone: "success", text: "12 passed" });
    expect(toolResultChip(bash("pnpm test", VITEST, "failed")))
      .toEqual({ kind: "tests", tone: "failure", text: "7557 passed, 1 failed" });
    expect(toolResultChip(bash("pytest", PYTEST)))
      .toEqual({ kind: "tests", tone: "failure", text: "212 passed, 2 failed" });
  });

  it("shows the HTTP status of a fetch", () => {
    expect(toolResultChip(bash("curl -i https://api.example.com/items", "HTTP/2 404\ncontent-type: application/json\n\n{}")))
      .toEqual({ kind: "http", tone: "failure", text: "HTTP 404" });
    expect(toolResultChip(bash("curl -X POST $API/issues", "HTTP 201")))
      .toEqual({ kind: "http", tone: "success", text: "HTTP 201" });
    expect(toolResultChip(bash("echo hi", "HTTP 500 is a status code"))).toBeNull();
  });

  it("names the connector and whether its action worked", () => {
    expect(toolResultChip({ rawName: "mcp__notion__create_page", name: "Create page", status: "completed", detail: "{\"id\":\"p1\"}" }))
      .toEqual({ kind: "connector", tone: "success", text: "Notion · done" });
    expect(toolResultChip({ rawName: "mcp__claude_ai_Google_Calendar__create_event", name: "Create event", status: "failed", detail: "403" }))
      .toEqual({ kind: "connector", tone: "failure", text: "Google Calendar · failed" });
  });

  it("guesses nothing for unknown tools, running calls or plain commands", () => {
    expect(toolResultChip({ rawName: "Read", name: "Read", status: "completed", detail: "12 passed (12)" })).toBeNull();
    expect(toolResultChip({ ...bash("pnpm test", "Tests  12 passed (12)"), status: "in_progress" })).toBeNull();
    expect(toolResultChip(bash("pnpm build", "built in 3.1s"))).toBeNull();
    expect(toolResultChip({ rawName: "mcp__notion__search", name: "Search", status: "in_progress" })).toBeNull();
  });
});
