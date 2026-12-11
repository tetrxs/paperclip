import { execFileSync } from "node:child_process";

export default function globalSetup() {
  execFileSync(process.execPath, ["e2e/build-harness.mjs"], { stdio: "inherit" });
}
