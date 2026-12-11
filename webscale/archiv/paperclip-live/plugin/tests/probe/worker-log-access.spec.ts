/**
 * Probe for ADR 0001: may the plugin worker read the run log file directly,
 * or must it go through the Paperclip API?
 *
 * The host (server 2026.1207.0, services/plugin-worker-manager.js, spawnProcess)
 * starts workers with child_process.fork, a minimal env and no execArgv, as the
 * same OS user as the server. These tests reproduce that spawn and check what
 * the SDK exposes for file and HTTP access.
 */
import { fork } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createTestHarness } from "@paperclipai/plugin-sdk/testing";
import type { PaperclipPluginManifestV1 } from "@paperclipai/plugin-sdk";

type ProbeResult = { ok: true; length: number; envKeys: string[] } | { ok: false; code: string };

const dir = mkdtempSync(join(tmpdir(), "live-probe-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function forkLikeHost(target: string): Promise<ProbeResult> {
  const workerEnv = {
    PATH: process.env.PATH ?? "",
    NODE_PATH: process.env.NODE_PATH ?? "",
    PAPERCLIP_PLUGIN_ID: "probe",
    NODE_ENV: "production",
    TZ: "UTC",
  };
  return new Promise((resolve, reject) => {
    const child = fork(join(__dirname, "fixtures", "read-file-worker.mjs"), [target], {
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      execArgv: [],
      env: workerEnv,
      detached: false,
    });
    child.once("message", (msg) => resolve(msg as ProbeResult));
    child.once("error", reject);
  });
}

const probeManifest: PaperclipPluginManifestV1 = {
  id: "webscalemedia.live-probe",
  apiVersion: 1,
  version: "0.0.0",
  displayName: "Probe",
  description: "probe",
  author: "probe",
  categories: ["ui"],
  capabilities: [],
  entrypoints: { worker: "./dist/worker.js" },
};

describe("worker access to the run log file", () => {
  it("is not blocked by the OS: a host-like fork can read a 0600 file of the same user", async () => {
    const logFile = join(dir, "run.ndjson");
    writeFileSync(logFile, '{"ts":"t","stream":"stdout","chunk":"x","seq":1}\n');
    chmodSync(logFile, 0o600);

    const result = await forkLikeHost(logFile);

    expect(result.ok).toBe(true);
    // The host strips the env: no API URL, token or instance path reaches the worker.
    if (result.ok) {
      expect(result.envKeys).toEqual(["NODE_ENV", "NODE_PATH", "PAPERCLIP_PLUGIN_ID", "PATH", "TZ"]);
    }
  });

  it("is not covered by any SDK capability: local folders need 'local.folders' plus operator setup", async () => {
    const harness = createTestHarness({ manifest: probeManifest });
    await expect(harness.ctx.localFolders.readText("company-1", "run-logs", "x.ndjson")).rejects.toThrow(
      /local\.folders/,
    );
  });

  it("cannot call the API without 'http.outbound' (and would still need its own token)", async () => {
    const harness = createTestHarness({ manifest: probeManifest });
    await expect(harness.ctx.http.fetch("http://127.0.0.1:3100/api/health")).rejects.toThrow(/http\.outbound/);
  });

  it("has no host client for heartbeat runs or run logs in the worker context", () => {
    const harness = createTestHarness({ manifest: probeManifest });
    const ctxKeys = Object.keys(harness.ctx);
    expect(ctxKeys).not.toContain("runs");
    expect(ctxKeys).not.toContain("heartbeatRuns");
    expect(ctxKeys).not.toContain("runLogs");
  });
});
