import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pinWorkspaceDependencyVersions, prepareMissingPackageFiles, stripPackLifecycleScripts } from "./prepare-bundled-package.mjs";

function fixture(pkg, existing = []) {
  const dir = mkdtempSync(join(tmpdir(), "prepare-files-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify(pkg));
  for (const entry of existing) mkdirSync(join(dir, entry), { recursive: true });
  return dir;
}

test("runs prepare:<entry> for a missing files entry with a matching script", () => {
  const dir = fixture({ files: ["dist", "ui-dist"], scripts: { "prepare:ui-dist": "x" } }, ["dist"]);
  const calls = [];
  try {
    const prepared = prepareMissingPackageFiles(dir, { run: (script, cwd) => calls.push([script, cwd]) });
    assert.deepEqual(prepared, ["ui-dist"]);
    assert.deepEqual(calls, [["prepare:ui-dist", dir]]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("leaves present entries and entries without a prepare script alone", () => {
  const dir = fixture({ files: ["dist", "ui-dist", "skills"], scripts: { "prepare:ui-dist": "x" } }, ["dist", "ui-dist"]);
  const calls = [];
  try {
    assert.deepEqual(prepareMissingPackageFiles(dir, { run: (script) => calls.push(script) }), []);
    assert.deepEqual(calls, []);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// scripts/release.sh copies the repo skills into these packages before packing;
// `paperclipai install --repo` packs them without release.sh, so each package
// has to produce its own copy.
test("packages that ship repo skills can prepare them without release.sh", async () => {
  const { execFileSync } = await import("node:child_process");
  const { existsSync, readFileSync } = await import("node:fs");
  const repoRoot = new URL("..", import.meta.url).pathname;
  for (const [dir, viaPrepack] of [["server", false], ["packages/adapters/claude-local", true], ["packages/adapters/codex-local", true]]) {
    const pkg = JSON.parse(readFileSync(join(repoRoot, dir, "package.json"), "utf8"));
    assert.ok(pkg.scripts?.["prepare:skills"], `${dir} has prepare:skills`);
    if (viaPrepack) assert.match(pkg.scripts.prepack ?? "", /prepare:skills/, `${dir} prepack runs prepare:skills`);
    const target = join(repoRoot, dir, "skills");
    try {
      execFileSync("bash", ["-c", pkg.scripts["prepare:skills"]], { cwd: join(repoRoot, dir) });
      assert.ok(existsSync(join(target, "paperclip", "SKILL.md")), `${dir}/skills holds the paperclip skill`);
    } finally { rmSync(target, { recursive: true, force: true }); }
  }
});

test("staged package drops pack lifecycle scripts that only work inside the repo", async () => {
  const { readFileSync } = await import("node:fs");
  const dir = fixture({ name: "x", scripts: { prepack: "a", postpack: "b", prepare: "c", start: "node d" } });
  try {
    stripPackLifecycleScripts(dir);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).scripts, { start: "node d" });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// release.sh gives every package one version, so materializePublishManifest writes the
// dependent's own version for `workspace:` ranges. A git install keeps the repo's real
// versions (plugin-sdk is 1.0.0 while server is 0.3.1), so the staged copy needs them.
test("staged package pins workspace dependencies to their real versions", async () => {
  const { readFileSync } = await import("node:fs");
  const root = mkdtempSync(join(tmpdir(), "pin-root-"));
  try {
    mkdirSync(join(root, "scripts"));
    writeFileSync(join(root, "scripts", "release-package-manifest.json"), JSON.stringify([
      { name: "@x/sdk", dir: "packages/sdk" }, { name: "@x/shared", dir: "packages/shared" }, { name: "@x/server", dir: "server" },
    ]));
    for (const [dir, name, version] of [["packages/sdk", "@x/sdk", "1.0.0"], ["packages/shared", "@x/shared", "0.3.1"]]) {
      mkdirSync(join(root, dir), { recursive: true });
      writeFileSync(join(root, dir, "package.json"), JSON.stringify({ name, version }));
    }
    const source = join(root, "server");
    mkdirSync(source);
    writeFileSync(join(source, "package.json"), JSON.stringify({
      name: "@x/server", version: "0.3.1",
      dependencies: { "@x/sdk": "workspace:*", "@x/shared": "workspace:^", left: "2.0.0" },
      optionalDependencies: { "@x/sdk": "workspace:~" },
    }));
    const staged = join(root, "staged");
    mkdirSync(staged);
    writeFileSync(join(staged, "package.json"), JSON.stringify({
      name: "@x/server", version: "0.3.1",
      dependencies: { "@x/sdk": "0.3.1", "@x/shared": "^0.3.1", left: "2.0.0" },
      optionalDependencies: { "@x/sdk": "~0.3.1" },
    }));
    pinWorkspaceDependencyVersions(source, staged, { sourceRoot: root });
    const pinned = JSON.parse(readFileSync(join(staged, "package.json"), "utf8"));
    assert.deepEqual(pinned.dependencies, { "@x/sdk": "1.0.0", "@x/shared": "^0.3.1", left: "2.0.0" });
    assert.deepEqual(pinned.optionalDependencies, { "@x/sdk": "~1.0.0" });
  } finally { rmSync(root, { recursive: true, force: true }); }
});
