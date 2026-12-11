import { describe, expect, it } from "vitest";
import { describeMaintenance } from "./maintenance-mode";

const now = new Date("2026-12-11T12:00:00Z");
const base = { draining: true, startedAt: now.toISOString(), expiresAt: null, activeRuns: 0, pendingWakes: 0, quiescent: true };

describe("describeMaintenance", () => {
  it("says nothing while maintenance mode is off", () => {
    expect(describeMaintenance({ ...base, draining: false }, now)).toBeNull();
    expect(describeMaintenance(undefined, now)).toBeNull();
  });

  it("counts the work that is still finishing", () => {
    const summary = describeMaintenance({ ...base, activeRuns: 2, pendingWakes: 1, quiescent: false }, now);
    expect(summary).toMatchObject({ tone: "waiting", title: "Maintenance mode: 2 runs and 1 wake still finishing" });
  });

  it("reports when it is safe to restart", () => {
    const summary = describeMaintenance(base, now);
    expect(summary?.tone).toBe("ready");
    expect(summary?.detail).toContain("Safe to update or restart now.");
  });

  it("mentions when it ends by itself", () => {
    const summary = describeMaintenance({ ...base, expiresAt: "2026-12-11T13:00:00Z" }, now);
    expect(summary?.detail).toMatch(/Ends by itself at/);
  });
});
