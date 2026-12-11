#!/usr/bin/env node
// A stand-in for the Discord REST API: answers the two calls a direct message
// needs and appends every message to a JSON lines file, with the time it
// arrived. The lab server sends to it through PAPERCLIP_DISCORD_API_URL.
//   node webscale/lab/fake-discord.mjs [--port 3299] [--out /home/lab/.paperclip-lab/discord-dms.jsonl]
// Use --status 403 to answer the message call with an error.

import fs from "node:fs";
import http from "node:http";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : dflt;
};
const port = Number(opt("port", 3299));
const out = opt("out", `${process.env.HOME || "/tmp"}/.paperclip-lab/discord-dms.jsonl`);
const failStatus = Number(opt("status", 0));

const channels = new Map();
http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => { body += chunk; });
  req.on("end", () => {
    const json = (status, value) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(value)); };
    const auth = req.headers.authorization ?? "";
    if (!auth.startsWith("Bot ")) return json(401, { message: "401: Unauthorized" });
    let parsed = {};
    try { parsed = body ? JSON.parse(body) : {}; } catch { return json(400, { message: "bad json" }); }
    if (req.method === "POST" && req.url?.endsWith("/users/@me/channels")) {
      const id = `dm-${parsed.recipient_id}`;
      channels.set(id, parsed.recipient_id);
      return json(200, { id, type: 1 });
    }
    const message = req.method === "POST" && req.url?.match(/\/channels\/([^/]+)\/messages$/);
    if (message) {
      if (failStatus) return json(failStatus, { message: "Cannot send messages to this user" });
      fs.appendFileSync(out, `${JSON.stringify({ at: new Date().toISOString(), recipient: channels.get(message[1]) ?? null, content: parsed.content })}\n`);
      return json(200, { id: `msg-${Date.now()}` });
    }
    return json(404, { message: "404: Not Found" });
  });
}).listen(port, "127.0.0.1", () => console.log(`fake discord on http://127.0.0.1:${port}/api/v10 -> ${out}`));
