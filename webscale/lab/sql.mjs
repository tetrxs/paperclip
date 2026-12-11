#!/usr/bin/env node
// Read-only look into the lab database: node webscale/lab/sql.mjs "select ..." [maxChars]
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const postgres = createRequire(path.join(here, "../../packages/db/package.json"))("postgres");
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const cfg = JSON.parse(fs.readFileSync(path.join(labHome, "home/instances/lab/config.json"), "utf8"));
const port = cfg.database?.embeddedPostgresPort ?? 54329;
const sql = postgres(`postgres://paperclip:paperclip@127.0.0.1:${port}/paperclip`, { max: 1, onnotice: () => {} });
try {
  await sql.begin("read only", async (tx) => {
    const rows = await tx.unsafe(process.argv[2]);
    console.log(JSON.stringify(rows, null, 1).slice(0, Number(process.argv[3] ?? 6000)));
  });
} finally {
  await sql.end();
}
