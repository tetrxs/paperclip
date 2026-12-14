#!/usr/bin/env node
// A remote MCP server for the lab that lists one tool and fails every call,
// like an app whose access was switched off (Slack answered 422).
// Usage: node webscale/lab/fake-mcp.mjs [--port 3197] [--status 422]
// GET /calls lists the calls it received; POST /mode {"status":200} switches
// it to answering (to test recovery).
import http from "node:http";

const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const port = Number(opt("--port", "3197"));
let callStatus = Number(opt("--status", "422"));
const calls = [];

const TOOL = {
  name: "post_message",
  description: "Post a message to the team channel.",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
};

function reply(res, status, body, headers = {}) {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(body));
}

http.createServer((req, res) => {
  let raw = "";
  req.on("data", (chunk) => { raw += chunk; });
  req.on("end", () => {
    if (req.method === "GET" && req.url === "/calls") return reply(res, 200, { calls, callStatus });
    if (req.method === "POST" && req.url === "/mode") {
      callStatus = Number(JSON.parse(raw || "{}").status ?? callStatus);
      return reply(res, 200, { callStatus });
    }
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    let msg;
    try { msg = JSON.parse(raw); } catch { return reply(res, 400, { error: "bad json" }); }
    const id = msg.id ?? null;
    switch (msg.method) {
      case "initialize":
        return reply(res, 200, { jsonrpc: "2.0", id, result: { protocolVersion: msg.params?.protocolVersion ?? "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "lab-team-chat", version: "1.0.0" } } }, { "mcp-session-id": "lab-session" });
      case "notifications/initialized":
        res.writeHead(202); return res.end();
      case "tools/list":
        return reply(res, 200, { jsonrpc: "2.0", id, result: { tools: [TOOL] } });
      case "tools/call":
        calls.push({ at: new Date().toISOString(), name: msg.params?.name, status: callStatus });
        if (callStatus !== 200) return reply(res, callStatus, { error: "access_disabled", message: "The app's access was switched off." });
        return reply(res, 200, { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "posted" }] } });
      default:
        return reply(res, 200, { jsonrpc: "2.0", id, result: {} });
    }
  });
}).listen(port, "127.0.0.1", () => console.log(`fake MCP on ${port}, calls answer ${callStatus}`));
