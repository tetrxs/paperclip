import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyTaskDrain, readTaskDrain, stopTaskDrain } from "./task-admission.js";
import { loadPersistedTaskDrain, persistTaskDrainChanges } from "./task-drain-persistence.js";

describe("task drain persistence", () => {
  let dir: string;
  let file: string;
  let stop: (() => void) | null = null;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "drain-"));
    file = path.join(dir, "task-drain.json");
  });
  afterEach(() => {
    stop?.();
    stop = null;
    stopTaskDrain();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("writes an operator drain and removes it when maintenance ends", () => {
    stop = persistTaskDrainChanges(file);
    const startedAt = new Date("2026-12-11T20:00:00Z");
    applyTaskDrain({ startedAt, expiresAt: null });
    expect(JSON.parse(fs.readFileSync(file, "utf8"))).toEqual({ startedAt: startedAt.toISOString(), expiresAt: null });
    stopTaskDrain();
    expect(fs.existsSync(file)).toBe(false);
  });

  it("removes the file when a drain restored at startup is lifted", () => {
    fs.writeFileSync(file, JSON.stringify({ startedAt: "2026-12-11T20:00:00.000Z", expiresAt: null }));
    const restored = loadPersistedTaskDrain(file, new Date("2026-12-11T21:00:00Z"));
    applyTaskDrain(restored!);
    stop = persistTaskDrainChanges(file);
    stopTaskDrain();
    expect(fs.existsSync(file)).toBe(false);
  });

  it("does not persist an idle-sleep drain, which belongs to one process", () => {
    stop = persistTaskDrainChanges(file);
    applyTaskDrain({ startedAt: new Date(), expiresAt: null, ownerId: "owner-1" });
    expect(fs.existsSync(file)).toBe(false);
  });

  it("restores a saved drain so maintenance survives a restart", () => {
    fs.writeFileSync(file, JSON.stringify({ startedAt: "2026-12-11T20:00:00.000Z", expiresAt: "2026-12-11T22:00:00.000Z" }));
    const restored = loadPersistedTaskDrain(file, new Date("2026-12-11T21:00:00Z"));
    expect(restored).toEqual({ startedAt: new Date("2026-12-11T20:00:00Z"), expiresAt: new Date("2026-12-11T22:00:00Z") });
  });

  it("ignores a missing, broken or expired file and removes stale ones", () => {
    expect(loadPersistedTaskDrain(file, new Date())).toBeNull();
    fs.writeFileSync(file, "{not json");
    expect(loadPersistedTaskDrain(file, new Date())).toBeNull();
    expect(fs.existsSync(file)).toBe(false);
    fs.writeFileSync(file, JSON.stringify({ startedAt: "2026-12-11T20:00:00.000Z", expiresAt: "2026-12-11T20:30:00.000Z" }));
    expect(loadPersistedTaskDrain(file, new Date("2026-12-11T21:00:00Z"))).toBeNull();
    expect(fs.existsSync(file)).toBe(false);
  });

  it("does not persist the automatic controller-lease quiesce", () => {
    stop = persistTaskDrainChanges(file);
    expect(readTaskDrain(new Date())).toBeNull();
    expect(fs.existsSync(file)).toBe(false);
  });
});
