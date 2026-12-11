import type { RunSummary } from "../data/api.js";
import { formatClock, formatDuration, formatNumber, formatStart } from "./format.js";
import { runState, type RunStats } from "./summary.js";

const STATE_LABEL = { queued: "Wartet", done: "Abgeschlossen", failed: "Fehlgeschlagen", cancelled: "Abgebrochen" } as const;

interface Props {
  run: RunSummary;
  agentName: string;
  stats: RunStats | null;
  now: number;
}

export function RunHeader({ run, agentName, stats, now }: Props) {
  const state = runState(run.status);
  const started = run.startedAt ?? run.createdAt;
  const running = state === "running";
  const durationMs = run.finishedAt && started ? Date.parse(run.finishedAt) - Date.parse(started) : null;
  return (
    <summary>
      <span className="caret" aria-hidden="true" />
      <span className="avatar" aria-hidden="true">
        {(agentName.trim()[0] ?? "?").toUpperCase()}
      </span>
      <span className="agent">{agentName}</span>
      <span className="badge">
        <span className={`dot ${running || state === "queued" ? "live" : state === "done" ? "done" : "err"}`} aria-hidden="true" />
        {running ? `Läuft seit ${formatClock(now - Date.parse(started))} Min.` : STATE_LABEL[state]}
      </span>
      {!running ? (
        <span className="muted">
          {formatStart(started)}
          {durationMs !== null ? ` · Dauer ${formatDuration(durationMs)}` : ""}
        </span>
      ) : null}
      {stats ? (
        <span className="stats">
          <span>
            <b>{formatNumber(stats.files)}</b> {stats.files === 1 ? "Datei" : "Dateien"}
            {running ? " bisher" : ""}
          </span>
          <span>
            <b>
              +{formatNumber(stats.linesAdded)} −{formatNumber(stats.linesRemoved)}
            </b>{" "}
            Zeilen
          </span>
          {stats.hasTests ? (
            <>
              {stats.testsFailed ? (
                <span className="rem">
                  <b>{formatNumber(stats.testsFailed)}</b> {stats.testsFailed === 1 ? "Test" : "Tests"} fehlgeschlagen
                </span>
              ) : null}
              <span>
                <b>{formatNumber(stats.testsPassed)}</b> bestanden
              </span>
            </>
          ) : (
            <span>{running ? "Tests: noch keine" : "keine Tests"}</span>
          )}
        </span>
      ) : null}
      {run.error ? <span className="rem">Fehler: {run.error}</span> : null}
    </summary>
  );
}
