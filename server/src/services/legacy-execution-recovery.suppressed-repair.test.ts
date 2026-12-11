import { describe, expect, it } from "vitest";
import { legacyExecutionNeedsReconciliation } from "./legacy-execution-recovery.js";

// A disposition repair run is cancelled before the adapter starts when another
// execution path already exists. No provider work happened, so there is nothing
// to reconcile, and a reconciliation hold would delay that other path.
describe("legacy reconciliation for a suppressed disposition repair", () => {
  const suppressed = {
    runtimeMode: "legacy",
    status: "cancelled",
    errorCode: "legacy_disposition_repair_suppressed",
    resultJson: { cancellation: { reason: "Disposition repair suppressed: existing_execution", source: "unknown" } },
    scheduledRetryAttempt: 0,
  } as const;

  it("needs no reconciliation", () => {
    expect(legacyExecutionNeedsReconciliation(suppressed as never)).toBe(false);
  });

  it("still holds other cancelled runs without bootstrap evidence", () => {
    expect(legacyExecutionNeedsReconciliation({ ...suppressed, errorCode: null } as never)).toBe(true);
  });
});
