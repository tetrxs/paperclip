// Minimal stand-in for a plugin worker. Tries to read a file with plain
// node:fs (no SDK, no capability) and reports the outcome over IPC.
import { readFileSync } from "node:fs";

const target = process.argv[2];
try {
  const content = readFileSync(target, "utf8");
  process.send?.({ ok: true, length: content.length, envKeys: Object.keys(process.env).sort() });
} catch (error) {
  process.send?.({ ok: false, code: error?.code ?? "UNKNOWN" });
}
