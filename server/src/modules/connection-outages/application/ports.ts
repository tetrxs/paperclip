import type { CallOutcome } from "../domain/outages.js";

/** A finished tool call on one of the company's connections. */
export interface SettledCall extends CallOutcome {
  companyId: string;
  connectionId: string;
  connectionName: string;
  errorMessage: string | null;
}

export interface OutageRecord {
  id: string;
  companyId: string;
  connectionId: string;
  connectionName: string;
  firstSeenAt: Date;
  lastSeenAt: Date;
  failureCount: number;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  notifiedAt: Date | null;
}

export interface OutageStore {
  /** The call's outcome, or null when it touched no connection or is not finished. */
  readCall(invocationId: string): Promise<SettledCall | null>;
  findOpen(connectionId: string): Promise<OutageRecord | null>;
  /** Opens an outage; null when another call opened it first. */
  open(call: SettledCall, at: Date): Promise<OutageRecord | null>;
  recordFailure(outageId: string, call: SettledCall, at: Date): Promise<void>;
  close(outageId: string, at: Date): Promise<void>;
  /** Marks the outage as told; false when someone else marked it first. */
  markNotified(outageId: string, at: Date): Promise<boolean>;
  listOpen(companyId: string): Promise<OutageRecord[]>;
}

export interface OutagePorts extends OutageStore {
  /** Tells the company's responsible person once per outage. */
  notifyOpened(outage: OutageRecord): Promise<void>;
  now(): Date;
  log(level: "info" | "warn", message: string, fields: Record<string, unknown>): void;
}
