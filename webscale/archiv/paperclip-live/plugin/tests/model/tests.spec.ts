import { describe, expect, it } from "vitest";
import { detectTestSummary } from "../../src/ui/model/tests.js";

describe("detectTestSummary", () => {
  it("reads vitest summaries", () => {
    expect(detectTestSummary("pnpm vitest run", " Test Files  2 passed (2)\n      Tests  24 passed | 1 skipped (25)\n")).toEqual({
      tool: "vitest", passed: 24, failed: 0, skipped: 1,
    });
    expect(detectTestSummary("pnpm test", " Test Files  1 failed | 1 passed (2)\n      Tests  2 failed | 22 passed (24)\n")).toEqual({
      tool: "vitest", passed: 22, failed: 2, skipped: 0,
    });
  });

  it("reads jest summaries", () => {
    expect(detectTestSummary("npx jest", "Tests:       1 failed, 2 skipped, 24 passed, 27 total\nTime: 3s")).toEqual({
      tool: "jest", passed: 24, failed: 1, skipped: 2,
    });
  });

  it("reads playwright summaries", () => {
    const out = "Running 4 tests using 2 workers\n\n  1 failed\n    [chromium] › a.spec.ts:1:1 › x\n  1 skipped\n  3 passed (4.1s)\n";
    expect(detectTestSummary("npx playwright test", out)).toEqual({ tool: "playwright", passed: 3, failed: 1, skipped: 1 });
  });

  it("reads pytest summaries", () => {
    expect(detectTestSummary("pytest -q", "....F\n===== 1 failed, 24 passed, 3 skipped in 1.20s =====\n")).toEqual({
      tool: "pytest", passed: 24, failed: 1, skipped: 3,
    });
    expect(detectTestSummary("python -m pytest", "24 passed in 0.51s\n")).toEqual({ tool: "pytest", passed: 24, failed: 0, skipped: 0 });
  });

  it("reads go test results", () => {
    const out = "ok  \texample.com/a\t0.012s\nok  \texample.com/b\t(cached)\nFAIL\texample.com/c\t0.031s\n?   \texample.com/d\t[no test files]\n";
    expect(detectTestSummary("go test ./...", out)).toEqual({ tool: "go", passed: 2, failed: 1, skipped: 1 });
  });

  it("returns null for output without a test summary", () => {
    expect(detectTestSummary("ls", "Tests are important\npassed the time")).toBeNull();
    expect(detectTestSummary("pnpm build", "built in 2.1s")).toBeNull();
  });
});
