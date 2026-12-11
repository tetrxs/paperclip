// Prints the number of runs that are running or claimed (read only).
// Usage: node active-runs.mjs [--list]
// PAPERCLIP_DATABASE_URL defaults to the embedded database of a local install.
import { createRequire } from "node:module";

const install = process.env.PAPERCLIP_INSTALL_DIR ?? `${process.env.HOME}/.paperclip/cli/installs/npm/2026.1207.0`;
const postgres = createRequire(`${install}/node_modules/`)("postgres");
const sql = postgres(process.env.PAPERCLIP_DATABASE_URL ?? "postgres://paperclip:paperclip@127.0.0.1:54329/paperclip", { max: 1 });
try {
  const rows = await sql.begin("read only", (tx) => tx`
    select r.id, r.status, r.started_at, a.name as agent
    from heartbeat_runs r left join agents a on a.id = r.agent_id
    where r.status in ('running', 'claimed') order by r.started_at`);
  if (process.argv.includes("--list")) {
    for (const row of rows) console.log(row.agent, row.status, row.started_at?.toISOString?.() ?? "");
  } else {
    console.log(rows.length);
  }
} finally {
  await sql.end();
}
