import { describe, expect, it } from "vitest";
import { decideOutage, isConnectionFailure, outageSummary } from "./outages.js";

const failed = (errorCode: string) => ({ status: "failed" as const, errorCode });

describe("isConnectionFailure", () => {
  it("counts failures of the app or the link to it", () => {
    for (const code of ["mcp_remote_status", "mcp_remote_fetch_failed", "tool_timeout", "oauth_reauthorization_required",
      "mcp_remote_missing_secret", "connector_unavailable", "runtime_failed", "remote_http_503"]) {
      expect(isConnectionFailure({ status: code === "tool_timeout" ? "timed_out" : "failed", errorCode: code })).toBe(true);
    }
  });

  it("leaves out what the agent caused or what is only a wait", () => {
    for (const code of ["tool_not_found", "idempotency_key_conflict", "human_review_required", "slack_task_required", "tool_execution_failed"]) {
      expect(isConnectionFailure(failed(code))).toBe(false);
    }
    // An answer too large for the request, or a sign-in refresh that only asks for a retry.
    for (const code of ["mcp_remote_response_too_large", "oauth_refresh_in_progress", "oauth_refreshed_retry_required", "oauth_refresh_superseded"]) {
      expect(isConnectionFailure(failed(code))).toBe(false);
    }
    expect(isConnectionFailure({ status: "rate_limited", errorCode: "runtime_capacity_unavailable" })).toBe(false);
    expect(isConnectionFailure({ status: "succeeded", errorCode: null })).toBe(false);
  });
});

describe("decideOutage", () => {
  it("opens an outage on the first failure of a working connection", () => {
    expect(decideOutage(failed("mcp_remote_status"), false)).toBe("open");
  });

  it("records a further failure on the open outage instead of a new one", () => {
    expect(decideOutage(failed("mcp_remote_status"), true)).toBe("record");
  });

  it("closes the outage when a call succeeds again", () => {
    expect(decideOutage({ status: "succeeded", errorCode: null }, true)).toBe("close");
    expect(decideOutage({ status: "succeeded", errorCode: null }, false)).toBe("none");
  });

  it("ignores failures that say nothing about the connection", () => {
    expect(decideOutage(failed("tool_not_found"), true)).toBe("none");
    expect(decideOutage(failed("tool_not_found"), false)).toBe("none");
  });
});

describe("outageSummary", () => {
  it("names the connection, since when it fails, and what it answered", () => {
    expect(outageSummary({ connectionName: "Team-Chat", firstSeenAt: new Date("2026-12-14T15:20:00Z"), lastErrorMessage: "Remote MCP server returned an HTTP error." }))
      .toBe("Team-Chat fails since 2026-12-14 15:20 UTC: Remote MCP server returned an HTTP error.");
  });
});
