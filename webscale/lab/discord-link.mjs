#!/usr/bin/env node
// Gives the lab company a Discord bot and links the lab board user to a
// Discord account, as if they had linked it by messaging the bot. The bot
// token is a lab value stored as a company secret; REST calls go to
// webscale/lab/fake-discord.mjs. Idempotent: a second run changes nothing.
//   labrun webscale/lab/discord-link.mjs [--status active|paused] [--unlink]
// Prints JSON.

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../../packages/db/package.json"));
const postgres = require("postgres");
const labHome = process.env.LAB_HOME || path.join(process.env.HOME || "/tmp", ".paperclip-lab");
const lab = JSON.parse(fs.readFileSync(path.join(labHome, "lab.json"), "utf8"));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const status = opt("status", "active");
const USER = "local-board";
const DISCORD_USER = "424242424242424242";

const cfg = JSON.parse(fs.readFileSync(path.join(labHome, "home/instances/lab/config.json"), "utf8"));
const sql = postgres(`postgres://paperclip:paperclip@127.0.0.1:${cfg.database?.embeddedPostgresPort ?? 54329}/paperclip`, { max: 1, onnotice: () => {} });
const companyId = lab.companyId;

if (args.includes("--unlink")) {
  await sql`update chat_identity_links set status = 'revoked', revoked_at = now() where company_id = ${companyId} and paperclip_user_id = ${USER}`;
  console.log(JSON.stringify({ unlinked: true }));
  await sql.end();
  process.exit(0);
}

let [endpoint] = await sql`select id from chat_endpoints where company_id = ${companyId} and provider = 'discord' and public_id = 'lab-discord'`;
if (!endpoint) {
  const res = await fetch(`${lab.url}/api/companies/${companyId}/secrets`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Lab Discord bot token", key: `lab_discord_bot_${Date.now().toString(36)}`, value: "lab-bot-token" }),
  });
  if (!res.ok) throw new Error(`secret create -> ${res.status} ${await res.text()}`);
  const secret = await res.json();
  const [agent] = await sql`select id from agents where company_id = ${companyId} and name = 'Lena'`;
  const [application] = await sql`insert into tool_applications (company_id, application_key, name, type, status)
    values (${companyId}, ${`chat:discord:lab-${Date.now()}`}, 'Discord', 'chat', 'active') returning id`;
  const refs = [{ secretId: secret.id, configPath: "credentials.botToken", versionSelector: "latest" }];
  const [connection] = await sql`insert into tool_connections (company_id, application_id, uid, name, connection_purpose, transport, status, credential_secret_refs)
    values (${companyId}, ${application.id}, ${`lab-discord-${Date.now()}`}, 'Discord', 'channel', 'chat_sdk', 'active', ${sql.json(refs)}) returning id`;
  await sql`insert into company_secret_bindings (company_id, secret_id, target_type, target_id, config_path)
    values (${companyId}, ${secret.id}, 'tool_connection', ${connection.id}, 'credentials.botToken')`;
  [endpoint] = await sql`insert into chat_endpoints (company_id, connection_id, provider, public_id, assigned_agent_id, status, provider_account_id, bot_username)
    values (${companyId}, ${connection.id}, 'discord', 'lab-discord', ${agent.id}, ${status}, 'lab-guild', 'lab-bot') returning id`;
}
await sql`update chat_endpoints set status = ${status} where id = ${endpoint.id}`;
let [principal] = await sql`select id from chat_external_principals where company_id = ${companyId} and provider = 'discord' and external_id = ${DISCORD_USER}`;
if (!principal) {
  [principal] = await sql`insert into chat_external_principals (company_id, provider, provider_account_id, external_id, handle, display_name)
    values (${companyId}, 'discord', 'lab-guild', ${DISCORD_USER}, 'board', 'Board') returning id`;
}
const [link] = await sql`select id from chat_identity_links where company_id = ${companyId} and principal_id = ${principal.id}`;
if (link) await sql`update chat_identity_links set status = 'linked', revoked_at = null, paperclip_user_id = ${USER} where id = ${link.id}`;
else await sql`insert into chat_identity_links (company_id, endpoint_id, principal_id, paperclip_user_id, status, confirmed_at)
  values (${companyId}, ${endpoint.id}, ${principal.id}, ${USER}, 'linked', now())`;
console.log(JSON.stringify({ endpointId: endpoint.id, status, discordUser: DISCORD_USER, user: USER }));
await sql.end();
