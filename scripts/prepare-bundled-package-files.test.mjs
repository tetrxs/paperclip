import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { prepareMissingPackageFiles } from "./prepare-bundled-package.mjs";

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
