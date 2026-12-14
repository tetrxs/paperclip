/**
 * An outage is one connection (an app an agent calls through Paperclip)
 * failing: it opens on the first failed call, gathers later failures, and
 * closes on the next successful call. One outage, one message to the person,
 * however many tasks run into it.
 */

/** The end of one tool call, as the gateway recorded it. */
export interface CallOutcome {
  status: string;
  errorCode: string | null;
}

/**
 * Codes the gateway uses when the app or the way to it failed: an HTTP error,
 * no answer, a lost sign-in, a missing secret, a stopped runtime. Codes for
 * a wrong tool name, a conflict or a review are the caller's matter.
 */
const CONNECTION_FAILURE_PREFIXES = ["mcp_remote_", "remote_http_", "oauth_", "runtime_failed", "runtime_execution_failed", "runtime_stopped"];
const CONNECTION_FAILURE_CODES = new Set([
  "tool_timeout", "connector_unavailable", "grant_credential_missing", "grant_credential_invalid",
  "missing_secret", "secret_missing", "binding_missing", "secret_deleted", "secret_inactive",
  "cognee_api_error", "github_publication_unavailable", "composio_broker_retired",
]);

/** Inside those prefixes: an answer too large for what was asked, and a
 * sign-in refresh that only asks the caller to try again. */
const NOT_CONNECTION_FAILURE_CODES = new Set([
  "mcp_remote_response_too_large", "oauth_refresh_in_progress", "oauth_refreshed_retry_required", "oauth_refresh_superseded",
]);

export function isConnectionFailure(outcome: CallOutcome): boolean {
  if (outcome.status !== "failed" && outcome.status !== "timed_out") return false;
  const code = outcome.errorCode ?? "";
  if (NOT_CONNECTION_FAILURE_CODES.has(code)) return false;
  if (CONNECTION_FAILURE_CODES.has(code)) return true;
  if (code.endsWith("_unavailable") && !code.startsWith("runtime_capacity")) return true;
  return CONNECTION_FAILURE_PREFIXES.some((prefix) => code.startsWith(prefix));
}

export type OutageDecision = "open" | "record" | "close" | "none";

export function decideOutage(outcome: CallOutcome, outageOpen: boolean): OutageDecision {
  if (outcome.status === "succeeded") return outageOpen ? "close" : "none";
  if (!isConnectionFailure(outcome)) return "none";
  return outageOpen ? "record" : "open";
}

/** One line for a person or an agent. */
export function outageSummary(outage: { connectionName: string; firstSeenAt: Date; lastErrorMessage: string | null }): string {
  const since = outage.firstSeenAt.toISOString().slice(0, 16).replace("T", " ");
  const detail = outage.lastErrorMessage?.trim().split("\n")[0]?.slice(0, 200);
  return `${outage.connectionName} fails since ${since} UTC${detail ? `: ${detail}` : "."}`;
}
