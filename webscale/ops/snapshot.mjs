// Read-only snapshot of an instance's data, to prove a cutover lost nothing.
//   node snapshot.mjs > before.json
//   node snapshot.mjs --compare before.json
// Counts the rows of every table and the tasks per status. --compare exits 1 when
// a table that existed before has fewer rows now or is gone; new tables are fine.
// PAPERCLIP_DATABASE_URL defaults to the embedded database of a local install.
import fs from "node:fs";
import { createRequire } from "node:module";

const paperclipHome = process.env.PAPERCLIP_HOME ?? `${process.env.HOME}/.paperclip`;
const candidates = [
  process.env.PAPERCLIP_INSTALL_DIR,
  `${paperclipHome}/cli/current`,
  `${paperclipHome}/cli/installs/npm/2026.1207.0`,
].filter(Boolean);
function loadPostgres() {
  for (const dir of candidates) {
    for (const base of [`${dir}/node_modules/`, `${dir}/node_modules/@paperclipai/db/`, `${dir}/node_modules/@paperclipai/server/`]) {
      try { return createRequire(base)("postgres"); } catch { /* next */ }
    }
  }
  throw new Error(`postgres module not found under: ${candidates.join(", ")} (set PAPERCLIP_INSTALL_DIR)`);
}

async function snapshot() {
  const postgres = loadPostgres();
  const sql = postgres(process.env.PAPERCLIP_DATABASE_URL ?? "postgres://paperclip:paperclip@127.0.0.1:54329/paperclip", { max: 1, onnotice: () => {} });
  try {
    return await sql.begin("read only", async (tx) => {
      const tables = await tx`select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`;
      const counts = {};
      for (const { table_name } of tables) {
        const [row] = await tx`select count(*)::int as n from ${tx(table_name)}`;
        counts[table_name] = row.n;
      }
      const statuses = await tx`select status, count(*)::int as n from issues group by status order by status`;
      return {
        takenAt: new Date().toISOString(),
        tables: counts,
        issuesByStatus: Object.fromEntries(statuses.map((r) => [r.status, r.n])),
      };
    });
  } finally {
    await sql.end();
  }
}

export function compareSnapshots(before, after) {
  const lost = [];
  const changed = [];
  for (const [table, n] of Object.entries(before.tables)) {
    const now = after.tables[table];
    if (now === undefined) lost.push(`${table}: table gone (had ${n})`);
    else if (now < n) lost.push(`${table}: ${n} -> ${now}`);
    else if (now !== n) changed.push(`${table}: ${n} -> ${now}`);
  }
  const added = Object.keys(after.tables).filter((t) => !(t in before.tables));
  const statuses = new Set([...Object.keys(before.issuesByStatus), ...Object.keys(after.issuesByStatus)]);
  const statusChanges = [...statuses]
    .filter((s) => (before.issuesByStatus[s] ?? 0) !== (after.issuesByStatus[s] ?? 0))
    .map((s) => `${s}: ${before.issuesByStatus[s] ?? 0} -> ${after.issuesByStatus[s] ?? 0}`);
  return { lost, changed, added, statusChanges };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(new URL(import.meta.url).pathname)) {
  const now = await snapshot();
  const i = process.argv.indexOf("--compare");
  if (i === -1) {
    console.log(JSON.stringify(now, null, 2));
  } else {
    const before = JSON.parse(fs.readFileSync(process.argv[i + 1], "utf8"));
    const { lost, changed, added, statusChanges } = compareSnapshots(before, now);
    const total = (s) => Object.values(s.issuesByStatus).reduce((a, b) => a + b, 0);
    console.log(`tasks: ${total(before)} -> ${total(now)}`);
    for (const line of statusChanges) console.log(`  status ${line}`);
    for (const line of added) console.log(`  new table ${line}`);
    for (const line of changed) console.log(`  grew ${line}`);
    for (const line of lost) console.log(`  LOST ${line}`);
    console.log(lost.length ? "RESULT: data missing" : "RESULT: nothing lost");
    process.exitCode = lost.length ? 1 : 0;
  }
}
