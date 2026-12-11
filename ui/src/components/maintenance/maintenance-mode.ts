import type { TaskDrainStatus } from "../../api/instanceSettings";

/** How long maintenance mode holds new runs unless ended earlier. */
export const MAINTENANCE_DURATIONS = [
  { label: "1 hour", ttlMs: 60 * 60_000 },
  { label: "4 hours", ttlMs: 4 * 60 * 60_000 },
  { label: "Until I end it", ttlMs: null },
] as const;

export type MaintenanceSummary = {
  tone: "waiting" | "ready";
  title: string;
  detail: string;
};

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** What the banner and the settings card say about the instance task drain; null when it is off. */
export function describeMaintenance(status: TaskDrainStatus | null | undefined, now: Date): MaintenanceSummary | null {
  if (!status?.draining) return null;
  const expires = status.expiresAt ? new Date(status.expiresAt) : null;
  const until =
    expires && !Number.isNaN(expires.getTime()) && expires.getTime() > now.getTime()
      ? ` Ends by itself at ${expires.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
      : "";
  if (status.quiescent) {
    return {
      tone: "ready",
      title: "Maintenance mode: nothing is running",
      detail: `New runs wait until maintenance mode ends. Safe to update or restart now.${until}`,
    };
  }
  const parts = [plural(status.activeRuns, "run")];
  if (status.pendingWakes > 0) parts.push(plural(status.pendingWakes, "wake"));
  return {
    tone: "waiting",
    title: `Maintenance mode: ${parts.join(" and ")} still finishing`,
    detail: `Running work ends normally, new runs wait until maintenance mode ends.${until}`,
  };
}
